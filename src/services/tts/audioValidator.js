import path from "path";
import { parseBuffer } from "music-metadata";

export const AUDIO_VALIDATION_RULES = {
  minBytes: 10 * 1024, // 10 KB
  maxBytes: 15 * 1024 * 1024, // 15 MB
  minDurationSeconds: 5,
  maxDurationSeconds: 180,
};

const ALLOWED_EXTENSIONS = new Set([".mp3", ".wav", ".m4a", ".ogg", ".webm"]);

const ALLOWED_MIME_TYPES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/wave",
  "audio/x-wav",
  "audio/mp4",
  "audio/x-m4a",
  "audio/m4a",
  "audio/ogg",
  "audio/opus",
  "audio/webm",
]);

function makeInvalidAudioError(message) {
  const err = new Error(message);
  err.code = "TTS_INVALID_AUDIO";
  err.statusCode = 400;
  return err;
}

/**
 * Inspects binary header magic bytes to reject renamed or corrupted non-audio files.
 * @param {Buffer} buffer
 * @returns {"mp3" | "wav" | "m4a" | "ogg" | "webm" | null}
 */
export function detectAudioFormat(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  // WAV: "RIFF"...."WAVE"
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WAVE"
  ) {
    return "wav";
  }

  // MP3: ID3 tag or MPEG audio frame sync (0xFF followed by 0xE0..0xFF)
  if (
    buffer.subarray(0, 3).toString("ascii") === "ID3" ||
    (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)
  ) {
    return "mp3";
  }

  // M4A / MP4: "ftyp" box at byte offset 4
  if (buffer.subarray(4, 8).toString("ascii") === "ftyp") {
    return "m4a";
  }

  // OGG: "OggS"
  if (buffer.subarray(0, 4).toString("ascii") === "OggS") {
    return "ogg";
  }

  // WebM / Matroska EBML header: 1A 45 DF A3
  if (
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return "webm";
  }

  return null;
}

/**
 * Validates uploaded voice sample size, extension, MIME type, magic bytes,
 * container integrity, and real audio duration before sending to Fish Audio.
 * @param {{ buffer: Buffer, originalname?: string, mimetype?: string }} file
 */
export async function validateVoiceSample(file) {
  if (!file || !Buffer.isBuffer(file.buffer)) {
    throw makeInvalidAudioError("Please upload an audio recording.");
  }

  const { buffer, originalname = "voice.mp3", mimetype = "" } = file;
  const ext = path.extname(originalname).toLowerCase();
  const normalizedMime = mimetype.split(";")[0].trim().toLowerCase();

  if (buffer.length < AUDIO_VALIDATION_RULES.minBytes) {
    throw makeInvalidAudioError(
      "Audio file is too small or empty. Please upload at least 5 seconds of clear speech."
    );
  }

  if (buffer.length > AUDIO_VALIDATION_RULES.maxBytes) {
    throw makeInvalidAudioError(
      "Audio file is too large. Maximum allowed size is 15 MB."
    );
  }

  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw makeInvalidAudioError(
      "Unsupported file extension. Allowed formats: MP3, WAV, M4A, OGG, WebM."
    );
  }

  if (normalizedMime && !ALLOWED_MIME_TYPES.has(normalizedMime)) {
    throw makeInvalidAudioError(
      "Unsupported audio MIME type. Allowed formats: MP3, WAV, M4A, OGG, WebM."
    );
  }

  const detectedFormat = detectAudioFormat(buffer);
  if (!detectedFormat) {
    throw makeInvalidAudioError(
      "File content does not match a valid audio format (possible corrupted or renamed file)."
    );
  }

  let metadata;
  try {
    metadata = await parseBuffer(buffer, {
      mimeType: normalizedMime || undefined,
      size: buffer.length,
    });
  } catch {
    throw makeInvalidAudioError(
      "Audio file appears corrupted or unreadable. Please re-export as MP3 or WAV."
    );
  }

  const durationSeconds = metadata?.format?.duration;
  if (
    typeof durationSeconds !== "number" ||
    !Number.isFinite(durationSeconds) ||
    durationSeconds <= 0
  ) {
    throw makeInvalidAudioError(
      "Could not determine audio duration. Please upload a valid MP3 or WAV recording (10–30 seconds recommended)."
    );
  }

  if (durationSeconds < AUDIO_VALIDATION_RULES.minDurationSeconds) {
    throw makeInvalidAudioError(
      `Audio is too short (${durationSeconds.toFixed(1)}s). Upload at least ${AUDIO_VALIDATION_RULES.minDurationSeconds} seconds (10–30s recommended).`
    );
  }

  if (durationSeconds > AUDIO_VALIDATION_RULES.maxDurationSeconds) {
    throw makeInvalidAudioError(
      `Audio is too long (${durationSeconds.toFixed(1)}s). Maximum allowed duration is ${AUDIO_VALIDATION_RULES.maxDurationSeconds} seconds.`
    );
  }

  return {
    detectedFormat,
    durationSeconds: Number(durationSeconds.toFixed(2)),
    byteSize: buffer.length,
    mimeType: normalizedMime || `audio/${detectedFormat}`,
    filename: originalname,
  };
}
