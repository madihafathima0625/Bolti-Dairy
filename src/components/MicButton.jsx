import React from 'react';
import { t } from '../i18n';

export const MicButton = ({
  flowState = 'idle',
  isSpeaking = false,
  speakingText = '',
  interimText = '',
  onMicClick,
  disabled = false,
}) => {
  const isListening = flowState === 'listening';
  const isProcessing = flowState === 'processing';

  let labelText = t('mic_label');
  if (isSpeaking) {
    labelText = t('mic_speaking');
  } else if (isListening) {
    labelText = t('mic_listening');
  } else if (isProcessing) {
    labelText = t('mic_processing');
  }

  return (
    <section className="hero-voice-section" aria-label={t('mic_label')}>
      <div className="mic-button-container">
        <div className={`mic-pulse-ring ${isListening || isSpeaking ? 'is-listening' : ''}`}>
          <button
            type="button"
            className={`main-mic-button ${isListening || isSpeaking ? 'is-listening' : ''} ${isProcessing ? 'is-processing' : ''}`}
            onClick={onMicClick}
            disabled={disabled || isProcessing}
            aria-label={labelText}
            aria-pressed={isListening || isSpeaking}
            title={labelText}
          >
            {/* Microphone Icon */}
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <line x1="12" x2="12" y1="19" y2="22" />
              <line x1="8" x2="16" y1="22" y2="22" />
            </svg>
          </button>
        </div>
        <span className="mic-label">{labelText}</span>
        {(isListening || isSpeaking) && (
          <span className="mic-stop-hint">{t('mic_tap_to_stop')}</span>
        )}
      </div>

      {isSpeaking && speakingText && (
        <div className="interim-transcript-box" aria-live="polite" data-testid="speaking-text">
          <span>{speakingText}</span>
        </div>
      )}

      {isListening && interimText && (
        <div className="interim-transcript-box" aria-live="polite">
          <span>{interimText}</span>
        </div>
      )}

      <div className="voice-helper-card">
        <p className="voice-helper-text">{t('mic_tap_hint')}</p>
        <p className="voice-examples">
          {t('mic_examples_intro')} {t('mic_example_1')} • {t('mic_example_2')} • {t('mic_example_3')}
        </p>
      </div>
    </section>
  );
};
