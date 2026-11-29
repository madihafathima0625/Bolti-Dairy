/**
 * Bolti Diary — Browser speechSynthesis Wrapper
 *
 * Provides Promise-based Hindi speech output with safety timeout,
 * async voiceschanged handling, and graceful fallback when no Hindi voice exists.
 */

const SAFETY_TIMEOUT_MS = 12000;
const VOICES_CHANGED_TIMEOUT_MS = 300;
const CANCELLED_RESULT = { spoken: false, reason: 'cancelled' };

let speechGeneration = 0;
let activeSpeechFinish = null;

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
    }
  }
  return speechGeneration;
}

export function cancel() {
  invalidateSpeech();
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

    const startSpeech = async () => {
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

      timer = setTimeout(() => {
        if (generation !== speechGeneration) return;
        finish({ spoken: true, reason: 'timeout' });
        try {
          synth.cancel();
        } catch {
          // Ignore synthesis cancel errors
        }
      }, SAFETY_TIMEOUT_MS);

      try {
        const utterance = new window.SpeechSynthesisUtterance(text);
        utterance.lang = lang;
        utterance.voice = voice;
        utterance.onend = () => {
          if (generation === speechGeneration) finish({ spoken: true });
        };
        utterance.onerror = () => {
          if (generation === speechGeneration) {
            finish({ spoken: false, reason: 'error' });
          }
        };

        synth.speak(utterance);
      } catch {
        finish({ spoken: false, reason: 'error' });
      }
    };

    startSpeech();
  });
}
