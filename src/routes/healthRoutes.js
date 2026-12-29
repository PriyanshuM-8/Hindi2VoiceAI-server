import { Router } from "express";
import { env } from "../config/env.js";
import { createVoiceStore } from "../services/tts/voiceStore.js";

const router = Router();
const voiceStore = createVoiceStore();

router.get("/", async (_req, res) => {
  const profile = await voiceStore.getActiveVoiceProfile();
  const voiceSummary = voiceStore.getPublicVoiceSummary(profile);

  res.status(200).json({
    status: "ok",
    service: "Hindi2Voice AI Server",
    timestamp: new Date().toISOString(),
    stt: {
      provider: env.stt.provider,
      model: env.stt.model,
      sampleRate: env.stt.sampleRate,
      encoding: env.stt.encoding,
      configured: Boolean(env.stt.apiKey),
    },
    translation: {
      provider: env.translation.provider,
      model: env.translation.model,
      configured: Boolean(env.translation.apiKey),
    },
    tts: {
      provider: env.tts.provider,
      model: env.tts.model,
      modelAllowed: env.tts.modelAllowed,
      configured: Boolean(env.tts.apiKey),
      voiceRegistered: voiceSummary.registered,
      voiceState: voiceSummary.state,
      maskedVoiceId: voiceSummary.maskedVoiceId,
    },
  });
});

export default router;
