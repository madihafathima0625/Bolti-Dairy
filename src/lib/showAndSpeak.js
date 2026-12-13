import * as speechInput from './speechInput';
import * as speechOutput from './speechOutput';
import { getSpeechLang } from '../i18n';

export async function showAndSpeak(messageText, lang = getSpeechLang()) {
  speechInput.abort();
  try {
    return await speechOutput.speak(messageText, { lang });
  } catch (error) {
    console.error('Unable to speak user-facing message.', error);
    return { spoken: false, reason: 'error' };
  }
}
