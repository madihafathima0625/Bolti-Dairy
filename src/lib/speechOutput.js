/**
 * Bolti Diary — Browser speechSynthesis Wrapper
 *
 * Provides Promise-based Hindi speech output with safety timeout,
 * async voiceschanged handling, and graceful fallback when no Hindi voice exists.
 */

const MIN_CHUNK_TIMEOUT_MS = 15000;
const MAX_SPEECH_CHUNK_LENGTH = 150;
const VOICES_CHANGED_TIMEOUT_MS = 300;
const CANCELLED_RESULT = { spoken: false, reason: 'cancelled' };

let speechGeneration = 0;
let activeSpeechFinish = null;
let activeUtterance = null;

function getSynthesis() {
  if (typeof window === 'undefined' || !window.speechSynthesis) {
    return null;
  }
  return window.speechSynthesis;
}

export function isSupported() {
  return Boolean(
    getSynthesis() && typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

/**
 * Picks a voice matching the requested language prefix (e.g. 'hi').
 *
 * @param {string} [lang='hi-IN']
 * @returns {SpeechSynthesisVoice | null}
 */
export function pickVoice(lang = 'hi-IN') {
  const synth = getSynthesis();
  if (!synth || typeof synth.getVoices !== 'function') return null;

  const prefix = lang.split('-')[0].toLowerCase();
  const voices = synth.getVoices() || [];
  if (voices.length === 0) return null;

  // Exact match first, then prefix match
  const exact = voices.find(
    (v) => typeof v.lang === 'string' && v.lang.toLowerCase() === lang.toLowerCase()
  );
  if (exact) return exact;

  const byPrefix = voices.find(
    (v) => typeof v.lang === 'string' && v.lang.toLowerCase().startsWith(prefix)
  );
  return byPrefix || null;
}

/**
 * Returns whether at least one voice matching `lang` (prefix) is available.
 *
 * @param {string} [lang='hi-IN']
 * @returns {boolean}
 */
export function hasVoice(lang = 'hi-IN') {
  return Boolean(pickVoice(lang));
}

/**
 * Waits briefly for async voiceschanged if voices list is initially empty.
 *
 * @param {SpeechSynthesis} synth
 * @returns {Promise<void>}
 */
function ensureVoicesLoaded(synth) {
  if (typeof synth.getVoices !== 'function') return Promise.resolve();
  const initial = synth.getVoices();
  if (initial && initial.length > 0) return Promise.resolve();

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (typeof synth.removeEventListener === 'function') {
        synth.removeEventListener('voiceschanged', onVoicesChanged);
      }
      resolve();
    };
    const onVoicesChanged = () => finish();

    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', onVoicesChanged);
    }
    setTimeout(finish, VOICES_CHANGED_TIMEOUT_MS);
  });
}

function splitLongChunk(chunk) {
  const chunks = [];
  let remaining = chunk.trim();

  while (remaining.length > MAX_SPEECH_CHUNK_LENGTH) {
    const commaIndex = remaining.lastIndexOf(',', MAX_SPEECH_CHUNK_LENGTH - 1);
    const spaceIndex = remaining.lastIndexOf(' ', MAX_SPEECH_CHUNK_LENGTH - 1);
    const breakIndex = Math.max(commaIndex, spaceIndex);
    const endIndex = breakIndex > 0
      ? breakIndex + (breakIndex === commaIndex ? 1 : 0)
      : MAX_SPEECH_CHUNK_LENGTH;
    chunks.push(remaining.slice(0, endIndex).trim());
    remaining = remaining.slice(endIndex).trim();
  }

  if (remaining) chunks.push(remaining);
  return chunks;
}

function splitSpeechText(text) {
  const sentenceChunks = text.match(/[^।.!?\n]+[।.!?]*|\n+/g) || [];
  return sentenceChunks.flatMap(splitLongChunk);
}

function chunkTimeout(chunk) {
  return Math.max(MIN_CHUNK_TIMEOUT_MS, chunk.length * 400);
}

function invalidateSpeech() {
  speechGeneration += 1;
  const finish = activeSpeechFinish;
  activeSpeechFinish = null;
  if (finish) finish(CANCELLED_RESULT);

  const synth = getSynthesis();
  if (synth && typeof synth.cancel === 'function') {
    try {
      synth.cancel();
    } catch {
      // Ignore synthesis cancel errors
    } finally {
      activeUtterance = null;
    }
  } else {
    activeUtterance = null;
  }
  return speechGeneration;
}

export function cancel() {
  invalidateSpeech();
}

export function getActiveUtterance() {
  return activeUtterance;
}

/**
 * Speaks text in the given language.
 * Cancels any ongoing speech first.
 * Resolves on end, error, or safety timeout (never rejects or hangs).
 * If no matching voice is available, resolves immediately without speaking.
 *
 * @param {string} text
 * @param {object} [options]
 * @param {string} [options.lang='hi-IN']
 * @returns {Promise<{ spoken: boolean, reason?: string }>}
 */
export async function speak(text, { lang = 'hi-IN' } = {}) {
  const generation = invalidateSpeech();
  if (!text || typeof text !== 'string') {
    return { spoken: false, reason: 'empty' };
  }
  const chunks = splitSpeechText(text);
  if (chunks.length === 0) {
    return { spoken: false, reason: 'empty' };
  }

  const synth = getSynthesis();
  if (!synth || typeof window.SpeechSynthesisUtterance === 'undefined') {
    return { spoken: false, reason: 'unsupported' };
  }

  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      if (activeSpeechFinish === finish) activeSpeechFinish = null;
      resolve(result);
    };
    activeSpeechFinish = finish;

    const speakChunk = async (index, didTimeout = false) => {
      if (settled) return;
      if (generation !== speechGeneration) {
        finish(CANCELLED_RESULT);
        return;
      }
      if (index >= chunks.length) {
        finish(didTimeout
          ? { spoken: true, reason: 'timeout' }
          : { spoken: true });
        return;
      }

      await ensureVoicesLoaded(synth);
      if (generation !== speechGeneration) {
        finish(CANCELLED_RESULT);
        return;
      }

      const voice = pickVoice(lang);
      if (!voice) {
        finish({ spoken: false, reason: 'no_voice' });
        return;
      }

      let chunkSettled = false;
      let utterance = null;
      const finishChunk = (result = {}) => {
        if (chunkSettled || settled) return;
        chunkSettled = true;
        if (activeUtterance === utterance) activeUtterance = null;
        if (timer !== null) {
          clearTimeout(timer);
          timer = null;
        }
        if (generation !== speechGeneration) {
          finish(CANCELLED_RESULT);
          return;
        }
        if (result.error) {
          finish({ spoken: false, reason: 'error' });
          return;
        }
        speakChunk(index + 1, didTimeout || Boolean(result.timeout));
      };

      const handleWatchdog = () => {
        if (generation !== speechGeneration || settled || chunkSettled) return;
        timer = null;
        if (synth.speaking) {
          timer = setTimeout(handleWatchdog, chunkTimeout(chunks[index]));
          return;
        }
        finishChunk({ timeout: true });
      };
      timer = setTimeout(handleWatchdog, chunkTimeout(chunks[index]));

      try {
        utterance = new window.SpeechSynthesisUtterance(chunks[index]);
        activeUtterance = utterance;
        utterance.lang = lang;
        utterance.voice = voice;
        utterance.onend = () => finishChunk();
        utterance.onerror = () => finishChunk({ error: true });

        synth.speak(utterance);
      } catch {
        finishChunk({ error: true });
      }
    };

    speakChunk(0);
  });
}
