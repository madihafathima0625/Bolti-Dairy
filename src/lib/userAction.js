import * as speechInput from './speechInput';
import * as speechOutput from './speechOutput';

const SPEAKER_TAP_GUARD_MS = 300;
const lastSpeakerTap = new WeakMap();

export function prepareForUserAction(target, invalidateFlow = () => {}, now = Date.now()) {
  const control = target?.closest?.('button, select, input[type="file"]');
  if (!control) return 'ignored';

  const isSpeaker =
    control.matches('.speaker-icon-btn, .history-summary-btn, [data-speech-action="true"]');
  if (isSpeaker) {
    const lastTap = lastSpeakerTap.get(control);
    if (lastTap !== undefined && now - lastTap < SPEAKER_TAP_GUARD_MS) {
      return 'suppressed';
    }
    lastSpeakerTap.set(control, now);
  }

  invalidateFlow();
  speechInput.abort();
  speechOutput.cancel();
  return 'prepared';
}
