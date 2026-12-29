import { env } from "../../config/env.js";
import { createAssemblyAiSession } from "./assemblyAiService.js";

const MAX_AUDIO_CHUNK_BYTES = 256 * 1024;
const MAX_PENDING_CHUNKS = 15;

/**
 * Manages active per-socket STT sessions, audio buffering while connecting,
 * validation, and leak-free cleanup.
 */
export function createSttSessionManager({
  createProviderSession = createAssemblyAiSession,
  sttConfig = env.stt,
} = {}) {
  const sessions = new Map();

  const stopSession = (clientId) => {
    const entry = sessions.get(clientId);
    if (!entry) {
      return false;
    }

    entry.pendingChunks.length = 0;
    entry.closing = true;
    sessions.delete(clientId);
    entry.providerSession.close();
    return true;
  };

  const startSession = (
    clientId,
    { onReady, onTranscript, onError, onClosed } = {}
  ) => {
    // Prevent duplicate sessions for the same Socket.IO client.
    if (sessions.has(clientId)) {
      stopSession(clientId);
    }

    const entry = {
      ready: false,
      closing: false,
      pendingChunks: [],
      providerSession: null,
    };

    try {
      const providerSession = createProviderSession({
        apiKey: sttConfig.apiKey,
        wsUrl: sttConfig.wsUrl,
        model: sttConfig.model,
        sampleRate: sttConfig.sampleRate,
        encoding: sttConfig.encoding,
        onBegin: (info) => {
          if (entry.closing || sessions.get(clientId) !== entry) {
            return;
          }
          entry.ready = true;

          // Flush any early audio frames captured while the handshake completed.
          while (entry.pendingChunks.length > 0 && !entry.closing) {
            const bufferedChunk = entry.pendingChunks.shift();
            providerSession.sendAudio(bufferedChunk);
          }

          onReady?.(info);
        },
        onTranscript: (payload) => {
          if (entry.closing || sessions.get(clientId) !== entry) {
            return;
          }
          onTranscript?.(payload);
        },
        onTermination: (summary) => {
          if (summary?.audioDurationSeconds) {
            console.log(
              `STT session ended (${clientId}): ${summary.audioDurationSeconds.toFixed(1)}s audio`
            );
          }
        },
        onError: (err) => {
          onError?.(err);
        },
        onClose: (details) => {
          if (sessions.get(clientId) === entry) {
            sessions.delete(clientId);
          }
          entry.pendingChunks.length = 0;
          onClosed?.(details);
        },
      });

      entry.providerSession = providerSession;
      sessions.set(clientId, entry);
      return true;
    } catch (err) {
      onError?.(err);
      return false;
    }
  };

  const sendAudio = (clientId, chunk) => {
    const entry = sessions.get(clientId);
    if (!entry || entry.closing) {
      return false;
    }

    const byteLength =
      chunk?.byteLength ?? (Buffer.isBuffer(chunk) ? chunk.length : 0);
    if (byteLength === 0 || byteLength > MAX_AUDIO_CHUNK_BYTES) {
      return false;
    }

    if (!entry.ready || !entry.providerSession.isOpen()) {
      if (entry.pendingChunks.length >= MAX_PENDING_CHUNKS) {
        entry.pendingChunks.shift();
      }
      entry.pendingChunks.push(chunk);
      return true;
    }

    return entry.providerSession.sendAudio(chunk);
  };

  return {
    startSession,
    sendAudio,
    stopSession,
    hasActiveSession: (clientId) => sessions.has(clientId),
    getActiveCount: () => sessions.size,
  };
}
