import { Router } from "express";
import multer from "multer";
import { env } from "../config/env.js";
import {
  AUDIO_VALIDATION_RULES,
  validateVoiceSample,
} from "../services/tts/audioValidator.js";
import { createFishAudioService } from "../services/tts/fishAudioService.js";
import { createVoiceStore } from "../services/tts/voiceStore.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: AUDIO_VALIDATION_RULES.maxBytes,
    files: 1,
  },
});

function handleSingleUpload(req, res, next) {
  upload.single("voice")(req, res, (err) => {
    if (!err) {
      next();
      return;
    }
    if (err.code === "LIMIT_FILE_SIZE") {
      res.status(400).json({
        code: "TTS_INVALID_AUDIO",
        error: "Audio file is too large. Maximum allowed size is 15 MB.",
      });
      return;
    }
    res.status(400).json({
      code: "TTS_INVALID_AUDIO",
      error: err.message || "Invalid voice upload request.",
    });
  });
}

function normalizeRequestKey(text) {
  return String(text || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function createTtsRouter({
  fishAudioService = createFishAudioService(),
  voiceStore = createVoiceStore(),
  ttsConfig = env.tts,
} = {}) {
  const router = Router();

  // Blocks only SIMULTANEOUS duplicate requests (cleared in finally so regeneration works).
  const inFlightTextKeys = new Set();
  const inFlightSegmentIds = new Set();

  const sendTtsError = (res, err) => {
    const statusCode = err?.statusCode || 500;
    const code = err?.code || "TTS_ERROR";
    if (statusCode >= 500) {
      console.error(`[TTS Route Error] ${code}:`, err?.message || err);
    }
    res.status(statusCode).json({
      code,
      error: err?.message || "Text-to-speech request failed.",
    });
  };

  router.get("/status", async (_req, res) => {
    const profile = await voiceStore.getActiveVoiceProfile();
    res.status(200).json({
      provider: ttsConfig.provider,
      model: ttsConfig.model,
      allowedModel: ttsConfig.allowedModel,
      modelAllowed: ttsConfig.modelAllowed,
      configured: Boolean(ttsConfig.apiKey),
      voice: voiceStore.getPublicVoiceSummary(profile),
    });
  });

  router.post("/voice/register", handleSingleUpload, async (req, res) => {
    try {
      const validated = await validateVoiceSample(req.file);
      const title =
        typeof req.body?.title === "string" && req.body.title.trim()
          ? req.body.title.trim().slice(0, 80)
          : "Hindi2Voice Personal Voice";

      const created = await fishAudioService.registerVoiceClone({
        buffer: req.file.buffer,
        filename: validated.filename,
        mimeType: validated.mimeType,
        title,
      });

      const saved = await voiceStore.saveVoiceProfile({
        voiceId: created.voiceId,
        title: created.title,
        state: created.state,
        visibility: "private",
      });

      res.status(201).json({
        voice: voiceStore.getPublicVoiceSummary(saved),
        sample: {
          format: validated.detectedFormat,
          durationSeconds: validated.durationSeconds,
          byteSize: validated.byteSize,
        },
      });
    } catch (err) {
      sendTtsError(res, err);
    }
  });

  router.get("/voice/status", async (_req, res) => {
    try {
      const profile = await voiceStore.getActiveVoiceProfile();
      if (!profile) {
        res.status(200).json({
          voice: voiceStore.getPublicVoiceSummary(null),
        });
        return;
      }

      const remote = await fishAudioService.getVoiceModelStatus(profile.voiceId);
      let updatedProfile = profile;

      if (profile.source === "file" && remote.state !== profile.state) {
        updatedProfile = await voiceStore.saveVoiceProfile({
          voiceId: profile.voiceId,
          title: remote.title || profile.title,
          state: remote.state,
          visibility: remote.visibility || profile.visibility,
        });
      } else {
        updatedProfile = {
          ...profile,
          state: remote.state,
          title: remote.title || profile.title,
        };
      }

      res.status(200).json({
        voice: voiceStore.getPublicVoiceSummary(updatedProfile),
      });
    } catch (err) {
      sendTtsError(res, err);
    }
  });

  router.post("/speak", async (req, res) => {
    const rawText = typeof req.body?.text === "string" ? req.body.text : "";
    const textKey = normalizeRequestKey(rawText);
    const segmentId =
      typeof req.body?.segmentId === "string" && req.body.segmentId.trim()
        ? req.body.segmentId.trim()
        : null;

    if (!textKey) {
      res.status(400).json({
        code: "TTS_EMPTY_INPUT",
        error: "Please enter English text to generate speech.",
      });
      return;
    }

    if (
      inFlightTextKeys.has(textKey) ||
      (segmentId && inFlightSegmentIds.has(segmentId))
    ) {
      res.status(409).json({
        code: "TTS_DUPLICATE_REQUEST",
        error:
          "Speech generation for this text is already in progress. Please wait.",
      });
      return;
    }

    inFlightTextKeys.add(textKey);
    if (segmentId) {
      inFlightSegmentIds.add(segmentId);
    }

    try {
      const profile = await voiceStore.getActiveVoiceProfile();
      if (!profile) {
        res.status(409).json({
          code: "TTS_VOICE_MISSING",
          error: "Please register your voice sample before generating speech.",
        });
        return;
      }

      // Always verify live readiness before allowing synthesis if not yet marked trained.
      let currentState = profile.state;
      if (currentState !== "trained") {
        const remote = await fishAudioService.getVoiceModelStatus(
          profile.voiceId
        );
        currentState = remote.state;

        if (profile.source === "file") {
          await voiceStore.saveVoiceProfile({
            voiceId: profile.voiceId,
            title: remote.title || profile.title,
            state: currentState,
            visibility: remote.visibility || profile.visibility,
          });
        }
      }

      if (currentState === "training") {
        res.status(409).json({
          code: "TTS_VOICE_NOT_READY",
          error:
            "Your voice model is still training. Please wait until it is trained before generating speech.",
        });
        return;
      }

      if (currentState === "failed") {
        res.status(409).json({
          code: "TTS_VOICE_FAILED",
          error:
            "Voice model training failed. Please upload a clearer 10–30s recording and register again.",
        });
        return;
      }

      const result = await fishAudioService.synthesizeSpeech({
        text: rawText,
        voiceId: profile.voiceId,
        format: "mp3",
      });

      res.setHeader("Content-Type", result.contentType);
      res.setHeader("Content-Length", result.audioBuffer.length);
      res.setHeader("X-TTS-Model", result.model);
      res.setHeader("X-TTS-Latency-Ms", String(result.latencyMs));
      res.setHeader(
        "Access-Control-Expose-Headers",
        "X-TTS-Model, X-TTS-Latency-Ms"
      );
      res.status(200).send(result.audioBuffer);
    } catch (err) {
      sendTtsError(res, err);
    } finally {
      inFlightTextKeys.delete(textKey);
      if (segmentId) {
        inFlightSegmentIds.delete(segmentId);
      }
    }
  });

  return router;
}

export default createTtsRouter();
