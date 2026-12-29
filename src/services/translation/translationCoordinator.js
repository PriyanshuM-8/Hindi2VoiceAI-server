import { translateHindiToEnglish } from "./geminiTranslationService.js";

const MAX_CACHE_ENTRIES = 200;
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_CONCURRENCY_PER_CLIENT = 2;

function normalizeForKey(text) {
  return String(text || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function hasTranslatableContent(text) {
  // Require at least one letter or digit (Unicode-aware for Devanagari + Latin).
  return /[\p{L}\p{N}]/u.test(text);
}

/**
 * Coordinates asynchronous, non-blocking Hindi → English translations per client
 * with deduplication, bounded caching, concurrency limits, and disconnect safety.
 */
export function createTranslationCoordinator({
  translateFn = translateHindiToEnglish,
  maxConcurrencyPerClient = MAX_CONCURRENCY_PER_CLIENT,
  cacheTtlMs = CACHE_TTL_MS,
} = {}) {
  const clientStates = new Map();
  const translationCache = new Map();

  const getClientState = (clientId) => {
    let state = clientStates.get(clientId);
    if (!state) {
      state = {
        activeCount: 0,
        queue: [],
        seenTurnKeys: new Set(),
        disconnected: false,
      };
      clientStates.set(clientId, state);
    }
    return state;
  };

  const getCachedTranslation = (normalizedKey) => {
    const entry = translationCache.get(normalizedKey);
    if (!entry) {
      return null;
    }
    if (Date.now() - entry.storedAt > cacheTtlMs) {
      translationCache.delete(normalizedKey);
      return null;
    }
    // Refresh LRU order.
    translationCache.delete(normalizedKey);
    translationCache.set(normalizedKey, entry);
    return entry.result;
  };

  const setCachedTranslation = (normalizedKey, result) => {
    if (translationCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = translationCache.keys().next().value;
      if (oldestKey !== undefined) {
        translationCache.delete(oldestKey);
      }
    }
    translationCache.set(normalizedKey, { result, storedAt: Date.now() });
  };

  const drainQueue = (clientId) => {
    const state = clientStates.get(clientId);
    if (!state || state.disconnected) {
      return;
    }

    while (
      state.activeCount < maxConcurrencyPerClient &&
      state.queue.length > 0
    ) {
      const task = state.queue.shift();
      state.activeCount += 1;

      void task.run().finally(() => {
        state.activeCount = Math.max(0, state.activeCount - 1);
        drainQueue(clientId);
      });
    }
  };

  /**
   * Returns true if this finalized (turnOrder, text) segment is a duplicate
   * and should be skipped by both transcript and translation emitters.
   */
  const registerFinalSegment = (clientId, { turnOrder, text }) => {
    const normalized = normalizeForKey(text);
    if (!normalized || !hasTranslatableContent(normalized)) {
      return { accepted: false, reason: "empty", normalized };
    }

    const state = getClientState(clientId);
    if (typeof turnOrder === "number") {
      const turnKey = `${turnOrder}:${normalized}`;
      if (state.seenTurnKeys.has(turnKey)) {
        return { accepted: false, reason: "duplicate", normalized };
      }
      state.seenTurnKeys.add(turnKey);
      if (state.seenTurnKeys.size > 500) {
        const oldest = state.seenTurnKeys.values().next().value;
        state.seenTurnKeys.delete(oldest);
      }
    }

    return { accepted: true, normalized };
  };

  /**
   * Schedules translation asynchronously without blocking audio streaming.
   */
  const queueTranslation = (
    clientId,
    { segmentId, sequence, text, normalized },
    { onStatus, onResult, onError } = {}
  ) => {
    const state = getClientState(clientId);
    if (state.disconnected) {
      return;
    }

    const cacheKey = normalized || normalizeForKey(text);
    const cached = getCachedTranslation(cacheKey);
    if (cached) {
      onResult?.({
        segmentId,
        sequence,
        sourceText: text,
        translatedText: cached.translatedText,
        provider: cached.provider,
        model: cached.model,
        latencyMs: 0,
        cached: true,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    onStatus?.({
      segmentId,
      sequence,
      state: "translating",
    });

    state.queue.push({
      run: async () => {
        if (state.disconnected) {
          return;
        }

        try {
          const result = await translateFn(text);
          if (state.disconnected) {
            return;
          }

          setCachedTranslation(cacheKey, result);
          onResult?.({
            segmentId,
            sequence,
            sourceText: text,
            translatedText: result.translatedText,
            provider: result.provider,
            model: result.model,
            latencyMs: result.latencyMs,
            cached: false,
            timestamp: new Date().toISOString(),
          });
        } catch (err) {
          if (state.disconnected) {
            return;
          }

          onError?.({
            segmentId,
            sequence,
            code: err?.code || "TRANSLATION_ERROR",
            message: err?.message || "Failed to translate Hindi text.",
          });
          onStatus?.({
            segmentId,
            sequence,
            state: "error",
            message: err?.message || "Failed to translate Hindi text.",
          });
        }
      },
    });

    drainQueue(clientId);
  };

  const resetSessionHistory = (clientId) => {
    const state = clientStates.get(clientId);
    if (state) {
      state.seenTurnKeys.clear();
    }
  };

  const cleanupClient = (clientId) => {
    const state = clientStates.get(clientId);
    if (!state) {
      return;
    }
    state.disconnected = true;
    state.queue.length = 0;
    state.seenTurnKeys.clear();
    clientStates.delete(clientId);
  };

  return {
    registerFinalSegment,
    queueTranslation,
    resetSessionHistory,
    cleanupClient,
    getCacheSize: () => translationCache.size,
  };
}
