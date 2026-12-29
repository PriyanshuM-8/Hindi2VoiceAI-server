import { env } from "../config/env.js";

/**
 * Registers Socket.IO events for real-time Speech-to-Text streaming
 * and triggers non-blocking Hindi → English translation on finalized turns.
 */
export function registerSttHandlers(
  socket,
  sessionManager,
  translationCoordinator
) {
  const clientId = socket.id;
  let segmentCounter = 0;
  let sessionEpoch = 0;

  const emitStatus = (state, message) => {
    socket.emit("stt:status", {
      state,
      ...(message ? { message } : {}),
    });
  };

  const emitError = (error) => {
    const message =
      error?.message || "Speech-to-text streaming error occurred.";
    const code = error?.code || "STT_ERROR";
    socket.emit("stt:error", { message, code });
    emitStatus("error", message);
  };

  socket.on("stt:start", (ack) => {
    let hadError = false;
    sessionEpoch += 1;
    translationCoordinator?.resetSessionHistory(clientId);
    emitStatus("connecting", "Connecting to AssemblyAI...");

    const started = sessionManager.startSession(clientId, {
      onReady: () => {
        emitStatus("listening", "Listening for Hindi speech...");
      },
      onTranscript: (data) => {
        const rawText =
          typeof data.transcript === "string" ? data.transcript.trim() : "";

        // Never translate unstable partial transcripts.
        if (!data.isFinal) {
          if (!rawText) {
            return;
          }
          socket.emit("stt:transcript", {
            transcript: rawText,
            isFinal: false,
            languageCode: data.languageCode,
            turnOrder: data.turnOrder,
            timestamp: new Date().toISOString(),
          });
          return;
        }

        if (!rawText) {
          return;
        }

        // Deduplicate finalized segments and skip punctuation-only noise.
        const check = translationCoordinator
          ? translationCoordinator.registerFinalSegment(clientId, {
              turnOrder: data.turnOrder,
              text: rawText,
            })
          : { accepted: true, normalized: rawText.toLowerCase() };

        if (!check.accepted) {
          return;
        }

        segmentCounter += 1;
        const sequence = segmentCounter;
        const segmentId = `${sessionEpoch}-${sequence}`;

        // Emit Hindi immediately so transcription never waits on translation API.
        socket.emit("stt:transcript", {
          segmentId,
          sequence,
          transcript: rawText,
          isFinal: true,
          languageCode: data.languageCode,
          turnOrder: data.turnOrder,
          timestamp: new Date().toISOString(),
        });

        translationCoordinator?.queueTranslation(
          clientId,
          {
            segmentId,
            sequence,
            text: rawText,
            normalized: check.normalized,
          },
          {
            onStatus: (statusPayload) => {
              socket.emit("translation:status", statusPayload);
            },
            onResult: (resultPayload) => {
              socket.emit("translation:result", resultPayload);
            },
            onError: (errPayload) => {
              console.error(`Translation error (${clientId}):`, errPayload.message);
              socket.emit("translation:error", errPayload);
            },
          }
        );
      },
      onError: (err) => {
        hadError = true;
        console.error(`STT error (${clientId}):`, err.message);
        emitError(err);
      },
      onClosed: ({ requested }) => {
        if (hadError) {
          return;
        }
        if (requested) {
          emitStatus("idle");
        } else if (socket.connected) {
          emitStatus("idle", "Transcription session closed.");
        }
      },
    });

    if (typeof ack === "function") {
      ack({
        ok: started,
        sampleRate: env.stt.sampleRate,
        encoding: env.stt.encoding,
        model: env.stt.model,
      });
    }
  });

  socket.on("stt:audio", (audioChunk) => {
    sessionManager.sendAudio(clientId, audioChunk);
  });

  socket.on("stt:stop", (ack) => {
    const hadSession = sessionManager.stopSession(clientId);
    if (hadSession) {
      emitStatus("stopping", "Finalizing transcription...");
    } else {
      emitStatus("idle");
    }

    if (typeof ack === "function") {
      ack({ ok: true });
    }
  });

  socket.on("disconnect", () => {
    sessionManager.stopSession(clientId);
    translationCoordinator?.cleanupClient(clientId);
  });
}
