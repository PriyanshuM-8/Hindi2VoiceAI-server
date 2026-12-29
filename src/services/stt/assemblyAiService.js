import WebSocket from "ws";

import { env } from "../../config/env.js";

const CONNECT_TIMEOUT_MS = 10_000;
const TERMINATE_GRACE_MS = 2_000;

/**
 * Builds the AssemblyAI v3 streaming WebSocket URL with query params.
 * @param {{ wsUrl: string, model: string, sampleRate: number, encoding: string }} config
 */
function buildStreamUrl({ wsUrl, model, sampleRate, encoding }) {
  const url = new URL(wsUrl);
  url.searchParams.set("speech_model", model);
  url.searchParams.set("sample_rate", String(sampleRate));
  url.searchParams.set("encoding", encoding);
  return url.toString();
}

/**
 * Converts supported binary payloads into a Node Buffer without unnecessary copies.
 * @param {unknown} chunk
 * @returns {Buffer | null}
 */
function toAudioBuffer(chunk) {
  if (Buffer.isBuffer(chunk)) {
    return chunk;
  }
  if (chunk instanceof ArrayBuffer) {
    return Buffer.from(chunk);
  }
  if (ArrayBuffer.isView(chunk)) {
    return Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
  }
  return null;
}

/**
 * Opens a real-time AssemblyAI v3 WebSocket streaming STT session.
 */
export function createAssemblyAiSession({
  apiKey,
  wsUrl,
  model,
  sampleRate,
  encoding,
  onBegin,
  onTranscript,
  onTermination,
  onError,
  onClose,
}) {
  if (!apiKey) {
    const error = new Error(
      `ASSEMBLYAI_API_KEY is not configured in ${env.envFileLabel}.`
    );
    error.code = "STT_NOT_CONFIGURED";
    throw error;
  }

  const streamUrl = buildStreamUrl({ wsUrl, model, sampleRate, encoding });
  const ws = new WebSocket(streamUrl, {
    headers: {
      // AssemblyAI v3 expects the raw API key without a "Bearer " prefix.
      Authorization: apiKey,
    },
  });

  let closed = false;
  let closingRequested = false;
  let connectTimer = null;
  let forceCloseTimer = null;

  const clearTimers = () => {
    if (connectTimer) {
      clearTimeout(connectTimer);
      connectTimer = null;
    }
    if (forceCloseTimer) {
      clearTimeout(forceCloseTimer);
      forceCloseTimer = null;
    }
  };

  connectTimer = setTimeout(() => {
    if (!closed && ws.readyState === WebSocket.CONNECTING) {
      const error = new Error(
        "Timed out connecting to AssemblyAI streaming service."
      );
      error.code = "STT_CONNECT_TIMEOUT";
      onError?.(error);
      ws.terminate();
    }
  }, CONNECT_TIMEOUT_MS);

  ws.on("open", () => {
    if (connectTimer) {
      clearTimeout(connectTimer);
      connectTimer = null;
    }
  });

  ws.on("message", (raw) => {
    let message;
    try {
      message = JSON.parse(raw.toString("utf8"));
    } catch {
      onError?.(new Error("Received malformed response from AssemblyAI."));
      return;
    }

    switch (message.type) {
      case "Begin":
        onBegin?.({
          sessionId: message.id || null,
          expiresAt: message.expires_at || null,
        });
        break;

      case "Turn":
        onTranscript?.({
          transcript: typeof message.transcript === "string" ? message.transcript : "",
          isFinal: Boolean(message.end_of_turn),
          languageCode: message.language_code || null,
          turnOrder:
            typeof message.turn_order === "number" ? message.turn_order : null,
          endOfTurnConfidence:
            typeof message.end_of_turn_confidence === "number"
              ? message.end_of_turn_confidence
              : null,
        });
        break;

      case "Termination":
        onTermination?.({
          audioDurationSeconds: message.audio_duration_seconds ?? 0,
          sessionDurationSeconds: message.session_duration_seconds ?? 0,
        });
        break;

      default:
        if (message.error) {
          const err = new Error(String(message.error));
          err.code = "STT_PROVIDER_ERROR";
          onError?.(err);
        }
        break;
    }
  });

  ws.on("unexpected-response", (_req, res) => {
    closingRequested = true;
    clearTimers();
    const status = res.statusCode || 500;
    const message =
      status === 401 || status === 403
        ? `AssemblyAI rejected the API key. Check ASSEMBLYAI_API_KEY in ${env.envFileLabel}.`
        : `AssemblyAI rejected the connection (HTTP ${status}).`;
    const err = new Error(message);
    err.code = `STT_HTTP_${status}`;
    onError?.(err);
    res.resume();
    ws.terminate();
  });

  ws.on("error", (err) => {
    if (closingRequested) {
      return;
    }
    const wrapped = new Error(err.message || "AssemblyAI WebSocket error.");
    wrapped.code = err.code || "STT_WS_ERROR";
    onError?.(wrapped);
  });

  ws.on("close", (code, reasonBuffer) => {
    if (closed) {
      return;
    }
    closed = true;
    clearTimers();
    const reason = reasonBuffer ? reasonBuffer.toString("utf8") : "";
    onClose?.({ code, reason, requested: closingRequested });
  });

  return {
    sendAudio(chunk) {
      if (closed || closingRequested || ws.readyState !== WebSocket.OPEN) {
        return false;
      }
      const buffer = toAudioBuffer(chunk);
      if (!buffer || buffer.length === 0) {
        return false;
      }
      ws.send(buffer);
      return true;
    },

    close() {
      if (closed || closingRequested) {
        return;
      }
      closingRequested = true;
      clearTimers();

      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: "Terminate" }));
        } catch {
          // Fall through to force close timer.
        }

        forceCloseTimer = setTimeout(() => {
          if (!closed) {
            ws.terminate();
          }
        }, TERMINATE_GRACE_MS);
        return;
      }

      if (ws.readyState === WebSocket.CONNECTING) {
        ws.terminate();
      }
    },

    isOpen() {
      return !closed && ws.readyState === WebSocket.OPEN;
    },
  };
}
