import React, { useState } from 'react';
import * as speechOutput from '../lib/speechOutput';
import { getSpeechLang, t } from '../i18n';
import { MicSvgIcon, WaveIcon, CheckIcon, SpeakerIcon } from './Icons';

export const PictureGuide = ({ onDismiss }) => {
  const [spokenFallback, setSpokenFallback] = useState('');

  const handleListenGuide = async () => {
    const text = t('guide_speak_all');
    const res = await speechOutput.speak(text, { lang: getSpeechLang() });
    if (res && !res.spoken && res.reason !== 'cancelled') {
      setSpokenFallback(text);
    }
  };

  return (
    <section
      className="picture-guide-card"
      role="region"
      aria-label={t('guide_title')}
      data-testid="first-run-guide"
    >
      <div className="picture-guide-header">
        <h2 className="picture-guide-title">{t('guide_title')}</h2>
        <button
          type="button"
          className="speaker-icon-btn"
          onClick={handleListenGuide}
          aria-label={t('guide_listen_btn')}
          title={t('guide_listen_btn')}
        >
          <SpeakerIcon size={22} />
        </button>
      </div>

      <ol className="picture-guide-steps">
        <li className="picture-guide-step">
          <span className="guide-step-icon step-mic">
            <MicSvgIcon size={26} />
          </span>
          <span className="guide-step-text">{t('guide_step_1')}</span>
        </li>
        <li className="picture-guide-step">
          <span className="guide-step-icon step-speak">
            <WaveIcon size={26} />
          </span>
          <span className="guide-step-text">{t('guide_step_2')}</span>
        </li>
        <li className="picture-guide-step">
          <span className="guide-step-icon step-confirm">
            <CheckIcon size={26} />
          </span>
          <span className="guide-step-text">{t('guide_step_3')}</span>
        </li>
      </ol>

      {spokenFallback && (
        <p className="tile-spoken-fallback" role="status">
          {spokenFallback}
        </p>
      )}

      <button
        type="button"
        className="action-btn btn-primary"
        onClick={onDismiss}
      >
        {t('guide_dismiss')}
      </button>
    </section>
  );
};
