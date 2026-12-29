import { env, FREE_FISH_TTS_MODEL } from "../../config/env.js";
import { normalizeTextForTts } from "./textNormalizer.js";

export const MAX_TTS_TEXT_LENGTH = 1000;

/**
 * Normalizes Fish Audio model states to: "training" | "trained" | "failed".
 * @param {unknown} rawState
 * @returns {"training" | "trained" | "failed"}
 */
export function normalizeVoiceModelState(rawState) {
  const value = String(rawState || "").trim().toLowerCase();

  if (value === "trained" || value === "ready" || value === "completed") {
    return "trained";
  }
  if (
    value === "failed" ||
    value === "error" ||
    value === "deleted" ||
    value === "cancelled"
  ) {
    return "failed";
  }
  return "training";
}

function makeTtsError(code, message, statusCode = 500) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  return err;
}

function assertApiConfigured(config = env.tts) {
  if (!config.apiKey) {
    throw makeTtsError(
      "TTS_NOT_CONFIGURED",
      `FISH_API_KEY is not configured in ${env.envFileLabel}.`,
      503
    );
  }
}

/**
 * Strictly prevents any silent or accidental fallback to paid Fish Audio models.
 */
function assertFreeModelOnly(config = env.tts) {
  if (!config.modelAllowed || config.model !== FREE_FISH_TTS_MODEL) {
    console.error(
      `[TTS Safety Guard] Blocked request for disallowed FISH_TTS_MODEL="${config.model}". Expected "${FREE_FISH_TTS_MODEL}".`
    );
    throw makeTtsError(
      "TTS_MODEL_BLOCKED",
      `TTS model configuration error. Only "${FREE_FISH_TTS_MODEL}" is permitted in this phase.`,
      500
    );
  }
}

function normalizeHttpError(status, detail = "") {
  const safeDetail = String(detail || "").slice(0, 200);
  if (status === 401 || status === 403) {
    return makeTtsError(
      "TTS_AUTH_ERROR",
      `Fish Audio rejected the API key. Check FISH_API_KEY in ${env.envFileLabel}.`,
      502
    );
  }
  if (status === 402) {
    return makeTtsError(
      "TTS_PAYMENT_REQUIRED",
      "Fish Audio reported insufficient credits or plan access for this request.",
      402
    );
  }
  if (status === 404) {
    return makeTtsError(
      "TTS_VOICE_MISSING",
      "Voice model was not found on Fish Audio. Please register your voice again.",
      404
    );
  }
  if (status === 429) {
    return makeTtsError(
      "TTS_RATE_LIMIT",
      "Fish Audio rate limit reached. Wait a moment and try again.",
      429
    );
  }
  if (status >= 400 && status < 500) {
    return makeTtsError(
      "TTS_BAD_REQUEST",
      safeDetail || `Fish Audio rejected the request (HTTP ${status}).`,
      400
    );
  }
  return makeTtsError(
    "TTS_API_ERROR",
    `Fish Audio service error (HTTP ${status}). Please try again.`,
    502
  );
}

async function fetchWithTimeout(url, options, timeoutMs, fetchImpl = fetch) {
  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetchImpl(url, {
      ...options,
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === "AbortError") {
      throw makeTtsError(
        "TTS_TIMEOUT",
        `Fish Audio request timed out after ${Math.round(timeoutMs / 1000)}s.`,
        504
      );
    }
    throw makeTtsError(
      "TTS_NETWORK_ERROR",
      "Network error while contacting Fish Audio.",
      502
    );
  } finally {
    clearTimeout(timerId);
  }
}

async function readSafeErrorMessage(response) {
  try {
    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const json = await response.json();
      return json?.message || json?.error || json?.detail || "";
    }
    return await response.text();
  } catch {
    return "";
  }
}

/**
 * Creates a modular Fish Audio client for private voice cloning, model polling, and MP3 TTS.
 */
export function createFishAudioService({
  config = env.tts,
  fetchImpl = fetch,
} = {}) {
  const registerVoiceClone = async ({
    buffer,
    filename = "voice-sample.mp3",
    mimeType = "audio/mpeg",
    title = "Hindi2Voice Personal Voice",
  }) => {
    assertApiConfigured(config);

    const formData = new FormData();
    formData.append("type", "tts");
    formData.append("title", String(title || "Hindi2Voice Personal Voice").slice(0, 80));
    formData.append("train_mode", "fast");
    formData.append("visibility", "private");

    const audioBlob = new Blob([buffer], { type: mimeType });
    formData.append("voices", audioBlob, filename);

    // Do NOT manually set Content-Type; fetch sets the multipart boundary automatically.
    const response = await fetchWithTimeout(
      `${config.baseUrl}/model`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: formData,
      },
      config.timeoutMs,
      fetchImpl
    );

    if (!response.ok) {
      const detail = await readSafeErrorMessage(response);
      throw normalizeHttpError(response.status, detail);
    }

    const payload = await response.json();
    const voiceId = typeof payload?._id === "string" ? payload._id.trim() : "";

    if (!voiceId) {
      throw makeTtsError(
        "TTS_API_ERROR",
        "Fish Audio did not return a voice model ID.",
        502
      );
    }

    return {
      voiceId,
      title: payload.title || title,
      state: normalizeVoiceModelState(payload.state),
      rawState: payload.state || null,
      visibility: payload.visibility || "private",
    };
  };

  const getVoiceModelStatus = async (voiceId) => {
    assertApiConfigured(config);

    if (!voiceId || typeof voiceId !== "string") {
      throw makeTtsError(
        "TTS_VOICE_MISSING",
        "No voice model is registered yet.",
        404
      );
    }

    const response = await fetchWithTimeout(
      `${config.baseUrl}/model/${encodeURIComponent(voiceId.trim())}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
        },
      },
      config.timeoutMs,
      fetchImpl
    );

    if (!response.ok) {
      const detail = await readSafeErrorMessage(response);
      throw normalizeHttpError(response.status, detail);
    }

    const payload = await response.json();
    return {
      voiceId: payload._id || voiceId,
      title: payload.title || null,
      state: normalizeVoiceModelState(payload.state),
      rawState: payload.state || null,
      visibility: payload.visibility || "private",
    };
  };

  const synthesizeSpeech = async ({ text, voiceId, format = "mp3" }) => {
    assertApiConfigured(config);
    assertFreeModelOnly(config);

    const cleanedText = typeof text === "string" ? text.trim() : "";
    if (!cleanedText) {
      throw makeTtsError(
        "TTS_EMPTY_INPUT",
        "Please enter English text to generate speech.",
        400
      );
    }

    if (cleanedText.length > MAX_TTS_TEXT_LENGTH) {
      throw makeTtsError(
        "TTS_TEXT_TOO_LONG",
        `Text exceeds the maximum length of ${MAX_TTS_TEXT_LENGTH} characters.`,
        400
      );
    }

    if (!voiceId || typeof voiceId !== "string") {
      throw makeTtsError(
        "TTS_VOICE_MISSING",
        "Please register your voice sample before generating speech.",
        409
      );
    }

    const normalizedText = normalizeTextForTts(cleanedText);

    const startedAt = Date.now();
    const response = await fetchWithTimeout(
      `${config.baseUrl}/v1/tts`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
          model: FREE_FISH_TTS_MODEL,
        },
        body: JSON.stringify({
          text: normalizedText,
          reference_id: voiceId.trim(),
          format,
        }),
      },
      config.timeoutMs,
      fetchImpl
    );

    if (!response.ok) {
      const detail = await readSafeErrorMessage(response);
      throw normalizeHttpError(response.status, detail);
    }

    const arrayBuffer = await response.arrayBuffer();
    const audioBuffer = Buffer.from(arrayBuffer);

    if (audioBuffer.length === 0) {
      throw makeTtsError(
        "TTS_EMPTY_RESPONSE",
        "Fish Audio returned empty audio data.",
        502
      );
    }

    return {
      audioBuffer,
      contentType: "audio/mpeg",
      model: FREE_FISH_TTS_MODEL,
      latencyMs: Date.now() - startedAt,
    };
  };

  return {
    registerVoiceClone,
    getVoiceModelStatus,
    synthesizeSpeech,
  };
}
