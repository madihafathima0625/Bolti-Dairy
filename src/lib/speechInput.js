/**
 * Bolti Diary — Browser SpeechRecognition Wrapper
 *
 * Wraps window.SpeechRecognition || window.webkitSpeechRecognition.
 * Privacy: Never console.logs transcripts or audio data.
 */

const AUTO_STOP_MS = 10000;

function getSpeechRecognitionConstructor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

/**
 * Maps Web Speech API error codes to stable application error codes.
 * Returns null for 'aborted' (which should be ignored).
 *
 * @param {string} errorCode
 * @returns {'mic_denied' | 'no_speech' | 'no_mic' | 'network' | 'unknown' | null}
 */
export function mapSpeechError(errorCode) {
  switch (errorCode) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'mic_denied';
    case 'no-speech':
      return 'no_speech';
    case 'audio-capture':
      return 'no_mic';
    case 'network':
      return 'network';
    case 'aborted':
      return null;
    default:
      return 'unknown';
  }
}

export function isSupported() {
  return Boolean(getSpeechRecognitionConstructor());
}

let activeRecognition = null;
let autoStopTimer = null;
let isListening = false;

function clearAutoStopTimer() {
  if (autoStopTimer !== null) {
    clearTimeout(autoStopTimer);
    autoStopTimer = null;
  }
}

/**
 * Starts speech recognition with a fresh recognition instance.
 * Prevents double-start if already listening.
 *
 * @param {object} [options]
 * @param {string} [options.lang='hi-IN']
 * @param {(text: string) => void} [options.onInterim]
 * @param {(text: string) => void} [options.onFinal]
 * @param {(code: string) => void} [options.onError]
 * @param {() => void} [options.onEnd]
 * @returns {boolean} true if started, false if unsupported or already listening
 */
export function start({
  lang = 'hi-IN',
  onInterim,
  onFinal,
  onError,
  onEnd,
} = {}) {
  const RecognitionCtor = getSpeechRecognitionConstructor();
  if (!RecognitionCtor) {
    if (typeof onError === 'function') {
      onError('unsupported');
    }
    return false;
  }

  if (isListening || activeRecognition) {
    return false;
  }

  const recognition = new RecognitionCtor();
  recognition.lang = lang;
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  activeRecognition = recognition;
  isListening = true;
  let receivedFinal = false;

  const armAutoStopTimer = () => {
    clearAutoStopTimer();
    autoStopTimer = setTimeout(() => {
      if (activeRecognition === recognition && isListening && !receivedFinal) {
        stop();
      }
    }, AUTO_STOP_MS);
  };
  armAutoStopTimer();

  recognition.onresult = (event) => {
    if (receivedFinal) return;

    const interimSegments = [];
    const finalSegments = [];

    for (let i = 0; i < event.results.length; i++) {
      const result = event.results[i];
      const text = result && result[0] ? result[0].transcript : '';
      if (result.isFinal) {
        if (text) finalSegments.push(text.trim());
      } else {
        if (text) interimSegments.push(text.trim());
      }
    }

    const interimTranscript = interimSegments.join(' ');
    const finalTranscript = finalSegments.join(' ');

    if (interimTranscript && typeof onInterim === 'function') {
      onInterim(interimTranscript.trim());
    }

    if (interimTranscript) {
      armAutoStopTimer();
    }

    if (finalTranscript && !interimTranscript) {
      receivedFinal = true;
      clearAutoStopTimer();
      if (typeof onFinal === 'function') {
        onFinal(finalTranscript.trim());
      }
    }
  };

  recognition.onerror = (event) => {
    clearAutoStopTimer();
    const mapped = mapSpeechError(event?.error);
    if (mapped && typeof onError === 'function') {
      onError(mapped);
    }
  };

  recognition.onend = () => {
    clearAutoStopTimer();
    if (activeRecognition === recognition) {
      activeRecognition = null;
      isListening = false;
    }
    if (typeof onEnd === 'function') {
      onEnd();
    }
  };

  try {
    recognition.start();
    return true;
  } catch {
    clearAutoStopTimer();
    activeRecognition = null;
    isListening = false;
    if (typeof onError === 'function') {
      onError('unknown');
    }
    return false;
  }
}

export function stop() {
  clearAutoStopTimer();
  if (activeRecognition) {
    try {
      activeRecognition.stop();
    } catch {
      // Ignore if already stopped
    }
  }
}

export function abort() {
  clearAutoStopTimer();
  if (activeRecognition) {
    const rec = activeRecognition;
    activeRecognition = null;
    isListening = false;
    try {
      rec.abort();
    } catch {
      // Ignore if already stopped
    }
  }
}
