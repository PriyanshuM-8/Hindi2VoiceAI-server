import dotenv from "dotenv";

dotenv.config(
  process.env.ENV_FILE_PATH ? { path: process.env.ENV_FILE_PATH } : undefined
);

export const FREE_FISH_TTS_MODEL = "s3-pro-free";

const parsedPort = Number(process.env.PORT);
const parsedSampleRate = Number(process.env.STT_SAMPLE_RATE);
const parsedTranslationTimeout = Number(process.env.TRANSLATION_TIMEOUT_MS);
const parsedFishTimeout = Number(process.env.FISH_TTS_TIMEOUT_MS);

const rawFishModel =
  (process.env.FISH_TTS_MODEL || "").trim() || FREE_FISH_TTS_MODEL;
const fishModelValid = rawFishModel === FREE_FISH_TTS_MODEL;

if (!fishModelValid) {
  console.error(
    `[Config Error] FISH_TTS_MODEL="${rawFishModel}" is blocked. Only "${FREE_FISH_TTS_MODEL}" is allowed in this phase to prevent paid fallback.`
  );
}

export const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  host: (process.env.HOST || "").trim() || undefined,
  port: Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 5000,
  envFileLabel: (process.env.H2V_ENV_LABEL || "").trim() || "server/.env",
  clientUrl: process.env.CLIENT_URL || "http://localhost:5173",
  clientDistDir: (process.env.CLIENT_DIST_DIR || "").trim() || null,
  stt: {
    provider: "assemblyai",
    apiKey: (process.env.ASSEMBLYAI_API_KEY || "").trim(),
    wsUrl:
      (process.env.ASSEMBLYAI_WS_URL || "").trim() ||
      "wss://streaming.assemblyai.com/v3/ws",
    model:
      (process.env.STT_MODEL || "").trim() || "assemblyai-stt-3-7-realtime",
    sampleRate:
      Number.isInteger(parsedSampleRate) && parsedSampleRate > 0
        ? parsedSampleRate
        : 16000,
    encoding: "pcm_s16le",
  },
  translation: {
    provider: "gemini",
    apiKey: (process.env.GEMINI_API_KEY || "").trim(),
    model:
      (process.env.TRANSLATION_MODEL || "").trim() || "gemini-3.5-flash-lite",
    timeoutMs:
      Number.isInteger(parsedTranslationTimeout) && parsedTranslationTimeout > 0
        ? parsedTranslationTimeout
        : 12000,
  },
  tts: {
    provider: "fish-audio",
    apiKey: (process.env.FISH_API_KEY || "").trim(),
    baseUrl: "https://api.fish.audio",
    model: rawFishModel,
    allowedModel: FREE_FISH_TTS_MODEL,
    modelAllowed: fishModelValid,
    voiceIdOverride: (process.env.FISH_VOICE_ID || "").trim(),
    voiceStorePath: (process.env.VOICE_STORE_PATH || "").trim() || null,
    timeoutMs:
      Number.isInteger(parsedFishTimeout) && parsedFishTimeout > 0
        ? parsedFishTimeout
        : 30000,
  },
};
