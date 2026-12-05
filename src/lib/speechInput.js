/**
 * Bolti Diary — Browser SpeechRecognition Wrapper
 *
 * Wraps window.SpeechRecognition || window.webkitSpeechRecognition.
 * Privacy: Never console.logs transcripts or audio data.
 */

const AUTO_STOP_MS = 10000;
const FINAL_RESULT_SETTLE_MS = 400;
const MAX_ALTERNATIVES = 5;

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
let finalizationTimer = null;
let isListening = false;

function clearAutoStopTimer() {
  if (autoStopTimer !== null) {
    clearTimeout(autoStopTimer);
    autoStopTimer = null;
  }
}

function clearFinalizationTimer() {
  if (finalizationTimer !== null) {
    clearTimeout(finalizationTimer);
    finalizationTimer = null;
  }
}

/**
 * Starts speech recognition with a fresh recognition instance.
 * Prevents double-start if already listening.
 *
 * @param {object} [options]
 * @param {string} [options.lang='hi-IN']
 * @param {(text: string) => void} [options.onInterim]
 * @param {(text: string, alternatives: Array<{ transcript: string, confidence: number | null }>) => void} [options.onFinal]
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
  recognition.maxAlternatives = MAX_ALTERNATIVES;

  activeRecognition = recognition;
  isListening = true;
  let finalDelivered = false;
  let recognitionEnded = false;
  let endCallbackDelivered = false;
  const finalSegments = new Map();

  const notifyEnd = () => {
    if (endCallbackDelivered) return;
    endCallbackDelivered = true;
    if (typeof onEnd === 'function') {
      onEnd();
    }
  };

  const deliverFinal = () => {
    if (finalDelivered || finalSegments.size === 0) return;
    clearFinalizationTimer();

    const segments = Array.from(finalSegments.entries())
      .sort(([indexA], [indexB]) => indexA - indexB)
      .map(([, alternatives]) => alternatives);
    const alternativeCount = Math.min(
      MAX_ALTERNATIVES,
      Math.max(...segments.map((alternatives) => alternatives.length))
    );
    const alternatives = Array.from({ length: alternativeCount }, (_, index) => {
      const selectedSegments = segments.map((segment) => segment[index] || segment[0]);
      const confidenceValues = selectedSegments
        .map((alternative) => alternative.confidence)
        .filter((confidence) => typeof confidence === 'number' && Number.isFinite(confidence));
      return {
        transcript: selectedSegments.map((alternative) => alternative.transcript).join(' ').trim(),
        confidence: confidenceValues.length
          ? confidenceValues.reduce((sum, confidence) => sum + confidence, 0) / confidenceValues.length
          : null,
      };
    }).filter((alternative) => alternative.transcript);

    if (alternatives.length === 0) return;
    finalDelivered = true;
    if (typeof onFinal === 'function') {
      onFinal(alternatives[0].transcript, alternatives);
    }
    if (recognitionEnded) {
      notifyEnd();
    }
  };

  const armAutoStopTimer = () => {
    clearAutoStopTimer();
    autoStopTimer = setTimeout(() => {
      if (activeRecognition === recognition && isListening && !finalDelivered) {
        stop();
      }
    }, AUTO_STOP_MS);
  };
  armAutoStopTimer();

  recognition.onresult = (event) => {
    if (finalDelivered) return;

    const interimSegments = [];

    for (let i = 0; i < event.results.length; i++) {
      const result = event.results[i];
      const firstAlternative = result && result[0];
      const text = firstAlternative ? firstAlternative.transcript : '';
      if (result.isFinal) {
        const resultLength = Number.isInteger(result.length)
          ? result.length
          : firstAlternative
            ? (result[1] ? 2 : 1)
            : 0;
        const alternatives = [];
        for (let alternativeIndex = 0; alternativeIndex < Math.min(resultLength, MAX_ALTERNATIVES); alternativeIndex += 1) {
          const alternative = result[alternativeIndex];
          if (alternative && typeof alternative.transcript === 'string' && alternative.transcript.trim()) {
            alternatives.push({
              transcript: alternative.transcript.trim(),
              confidence: typeof alternative.confidence === 'number' && Number.isFinite(alternative.confidence)
                ? alternative.confidence
                : null,
            });
          }
        }
        if (alternatives.length > 0) {
          finalSegments.set(i, alternatives);
        }
      } else {
        if (text) interimSegments.push(text.trim());
      }
    }

    const interimTranscript = interimSegments.join(' ');
    if (interimTranscript && typeof onInterim === 'function') {
      onInterim(interimTranscript.trim());
    }

    if (interimTranscript) {
      armAutoStopTimer();
    }

    if (finalSegments.size > 0) {
      clearAutoStopTimer();
      clearFinalizationTimer();
      finalizationTimer = setTimeout(deliverFinal, FINAL_RESULT_SETTLE_MS);
    }
  };

  recognition.onerror = (event) => {
    clearAutoStopTimer();
    if (finalSegments.size > 0) {
      deliverFinal();
      return;
    }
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
    recognitionEnded = true;
    if (finalSegments.size > 0 && !finalDelivered) {
      return;
    }
    notifyEnd();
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
  clearFinalizationTimer();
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
