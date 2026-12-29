import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { env } from "../../config/env.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_STORE_PATH = path.resolve(
  __dirname,
  "../../../data/voice-profile.json"
);

/**
 * Masks a voice model ID so the full private identifier is never exposed to clients.
 * @param {string | null | undefined} voiceId
 * @returns {string | null}
 */
export function maskVoiceId(voiceId) {
  if (!voiceId || typeof voiceId !== "string") {
    return null;
  }
  const trimmed = voiceId.trim();
  if (trimmed.length <= 4) {
    return "****";
  }
  return `****${trimmed.slice(-4)}`;
}

/**
 * Local JSON persistence for DEVELOPMENT ONLY (server/data/voice-profile.json is gitignored).
 * Production deployments should store per-user voice model IDs in an encrypted database
 * or secrets manager with strict user authorization and audit controls.
 */
export function createVoiceStore(storePath) {
  const resolvedStorePath =
    storePath || env.tts.voiceStorePath || DEFAULT_STORE_PATH;

  const readStoredProfile = async () => {
    try {
      const raw = await fs.readFile(resolvedStorePath, "utf8");
      if (!raw.trim()) {
        return null;
      }

      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || !parsed.voiceId) {
        console.warn(
          "[VoiceStore] Ignoring invalid voice profile structure in voice-profile.json."
        );
        return null;
      }

      return {
        voiceId: String(parsed.voiceId).trim(),
        title: typeof parsed.title === "string" ? parsed.title : "My Voice",
        state: typeof parsed.state === "string" ? parsed.state : "training",
        visibility: parsed.visibility === "private" ? "private" : "private",
        source: "file",
        createdAt: parsed.createdAt || null,
        updatedAt: parsed.updatedAt || null,
      };
    } catch (err) {
      if (err?.code === "ENOENT") {
        return null;
      }
      console.warn(
        "[VoiceStore] Could not parse voice-profile.json safely:",
        err?.message || "malformed JSON"
      );
      return null;
    }
  };

  const getActiveVoiceProfile = async () => {
    if (env.tts.voiceIdOverride) {
      const stored = await readStoredProfile();
      const matchesOverride = stored?.voiceId === env.tts.voiceIdOverride;
      return {
        voiceId: env.tts.voiceIdOverride,
        title: matchesOverride ? stored.title : "Configured Env Voice",
        state: matchesOverride ? stored.state : "training",
        visibility: "private",
        source: "env",
        createdAt: matchesOverride ? stored.createdAt : null,
        updatedAt: matchesOverride ? stored.updatedAt : null,
      };
    }

    return readStoredProfile();
  };

  const saveVoiceProfile = async ({
    voiceId,
    title = "My Voice",
    state = "training",
    visibility = "private",
  }) => {
    if (!voiceId || typeof voiceId !== "string") {
      throw new Error("A valid voiceId is required to save a voice profile.");
    }

    const now = new Date().toISOString();
    const existing = await readStoredProfile();
    const isSameVoice = existing?.voiceId === voiceId.trim();

    const record = {
      voiceId: voiceId.trim(),
      title: String(title || "My Voice").slice(0, 80),
      state,
      visibility,
      createdAt: isSameVoice ? existing.createdAt || now : now,
      updatedAt: now,
    };

    const dir = path.dirname(resolvedStorePath);
    await fs.mkdir(dir, { recursive: true });

    // Atomic write avoids corrupting voice-profile.json on abrupt shutdown.
    const tempPath = `${resolvedStorePath}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tempPath, JSON.stringify(record, null, 2), "utf8");
    await fs.rename(tempPath, resolvedStorePath);

    return {
      ...record,
      source: "file",
    };
  };

  const getPublicVoiceSummary = (profile) => {
    if (!profile) {
      return {
        registered: false,
        maskedVoiceId: null,
        title: null,
        state: "none",
        visibility: null,
        source: null,
        updatedAt: null,
      };
    }

    return {
      registered: true,
      maskedVoiceId: maskVoiceId(profile.voiceId),
      title: profile.title,
      state: profile.state,
      visibility: profile.visibility,
      source: profile.source,
      updatedAt: profile.updatedAt,
    };
  };

  return {
    getActiveVoiceProfile,
    saveVoiceProfile,
    getPublicVoiceSummary,
  };
}
