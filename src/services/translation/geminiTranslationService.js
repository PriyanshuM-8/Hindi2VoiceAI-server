import { GoogleGenAI } from "@google/genai";
import { env } from "../../config/env.js";

const SYSTEM_INSTRUCTION = [
  "You are a real-time spoken Hindi-to-English translator for live job interviews.",
  "Translate the speaker's Hindi (Devanagari or Romanized) or Hindi-English mixed (Hinglish) text into natural, fluent, conversational English.",
  "Preserve the exact meaning and speaker tone. Avoid awkward literal word-for-word phrasing.",
  "Preserve proper nouns, person names (e.g., Priyanshu), company names, and technical terms exactly as intended (e.g., MERN Stack, JavaScript, React, Node.js, Express, MongoDB, TypeScript, Socket.IO, REST API, SQL, AWS, Git).",
  "If the input is already fluent English, keep it natural with minor grammar/punctuation cleanup only.",
  "Return ONLY the final translated English text. Do not include quotes, explanations, notes, markdown, or labels like 'Translation:'.",
].join(" ");

let cachedApiKey = null;
let cachedClient = null;

function getClient(apiKey) {
  if (!apiKey) {
    const err = new Error(
      `GEMINI_API_KEY is not configured in ${env.envFileLabel}.`
    );
    err.code = "TRANSLATION_NOT_CONFIGURED";
    throw err;
  }

  if (cachedClient && cachedApiKey === apiKey) {
    return cachedClient;
  }

  cachedApiKey = apiKey;
  cachedClient = new GoogleGenAI({ apiKey });
  return cachedClient;
}

/**
 * Normalizes Gemini SDK / network errors into safe, user-friendly error objects.
 * Never exposes API keys.
 */
function normalizeTranslationError(error, timeoutMs) {
  if (error?.code === "TRANSLATION_NOT_CONFIGURED") {
    return error;
  }

  if (error?.name === "AbortError" || error?.code === "TRANSLATION_TIMEOUT") {
    const err = new Error(
      `Translation timed out after ${Math.round(timeoutMs / 1000)}s. Please try again.`
    );
    err.code = "TRANSLATION_TIMEOUT";
    return err;
  }

  const status = error?.status ?? error?.statusCode;
  const rawMessage = String(error?.message || "");
  const upperMessage = rawMessage.toUpperCase();

  if (
    status === 429 ||
    upperMessage.includes("RESOURCE_EXHAUSTED") ||
    upperMessage.includes("RATE LIMIT") ||
    upperMessage.includes("QUOTA")
  ) {
    const err = new Error(
      "Gemini API rate limit or free-tier quota reached. Wait a moment and speak again."
    );
    err.code = "TRANSLATION_RATE_LIMIT";
    return err;
  }

  if (
    status === 401 ||
    status === 403 ||
    upperMessage.includes("API_KEY_INVALID") ||
    upperMessage.includes("PERMISSION_DENIED")
  ) {
    const err = new Error(
      `Gemini API rejected the key. Check GEMINI_API_KEY in ${env.envFileLabel}.`
    );
    err.code = "TRANSLATION_AUTH_ERROR";
    return err;
  }

  if (
    error?.code === "ENOTFOUND" ||
    error?.code === "ECONNRESET" ||
    error?.code === "ETIMEDOUT" ||
    upperMessage.includes("FETCH FAILED") ||
    upperMessage.includes("NETWORK")
  ) {
    const err = new Error(
      "Network error while reaching the Gemini translation service."
    );
    err.code = "TRANSLATION_NETWORK_ERROR";
    return err;
  }

  const err = new Error(
    "Translation service encountered an error. Please try again."
  );
  err.code = "TRANSLATION_API_ERROR";
  return err;
}

/**
 * Translates a finalized Hindi or Hinglish segment into natural English using Gemini.
 * @param {string} sourceText
 * @param {object} [options]
 * @returns {Promise<{ translatedText: string, provider: string, model: string, latencyMs: number }>}
 */
export async function translateHindiToEnglish(sourceText, options = {}) {
  const cleanedText = typeof sourceText === "string" ? sourceText.trim() : "";
  if (!cleanedText) {
    const err = new Error("Cannot translate empty text.");
    err.code = "TRANSLATION_EMPTY_INPUT";
    throw err;
  }

  const apiKey = options.apiKey ?? env.translation.apiKey;
  const model = options.model ?? env.translation.model;
  const timeoutMs = options.timeoutMs ?? env.translation.timeoutMs;

  const ai = getClient(apiKey);
  const startedAt = Date.now();

  let timerId = null;
  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      const err = new Error("Translation request timed out.");
      err.code = "TRANSLATION_TIMEOUT";
      reject(err);
    }, timeoutMs);
  });

  try {
    const apiPromise = ai.models.generateContent({
      model,
      contents: cleanedText,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        temperature: 0.2,
      },
    });

    const response = await Promise.race([apiPromise, timeoutPromise]);
    const translatedText =
      typeof response?.text === "string" ? response.text.trim() : "";

    if (!translatedText) {
      const err = new Error("Translation provider returned an empty response.");
      err.code = "TRANSLATION_EMPTY_RESPONSE";
      throw err;
    }

    return {
      translatedText,
      provider: "gemini",
      model,
      latencyMs: Date.now() - startedAt,
    };
  } catch (error) {
    if (error?.code === "TRANSLATION_EMPTY_RESPONSE") {
      throw error;
    }
    throw normalizeTranslationError(error, timeoutMs);
  } finally {
    if (timerId) {
      clearTimeout(timerId);
    }
  }
}
