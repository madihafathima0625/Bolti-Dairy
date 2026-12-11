import * as speechInput from './speechInput';
import * as speechOutput from './speechOutput';

export async function showAndSpeak(messageText) {
  speechInput.abort();
  try {
    return await speechOutput.speak(messageText, { lang: 'hi-IN' });
  } catch (error) {
    console.error('Unable to speak user-facing message.', error);
    return { spoken: false, reason: 'error' };
  }
}
