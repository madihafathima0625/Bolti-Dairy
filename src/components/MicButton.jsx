import React, { useState } from 'react';
import { t } from '../i18n';
import { MicSvgIcon, SpeakerIcon, CheckIcon } from './Icons';

export const MicButton = ({
  variant = 'hero',
  flowState = 'idle',
  isSpeaking = false,
  speakingText = '',
  interimText = '',
  recognizedText = '',
  draft = null,
  speechSupported = true,
  onMicClick,
  disabled = false,
}) => {
  const isListening = flowState === 'listening';
  const isListeningOnly = isListening && !isSpeaking;
  const isProcessing = flowState === 'processing';
  const isConfirming = flowState === 'confirming' && draft;

  let labelText = t('partner_mic_label');
  let floatingLabelText = t('mic_tap_to_speak');
  if (isSpeaking) {
    labelText = t('mic_speaking');
    floatingLabelText = t('mic_speaking');
  } else if (isListening) {
    labelText = t('mic_listening');
    floatingLabelText = t('mic_listening');
  } else if (isProcessing) {
    labelText = t('mic_processing');
    floatingLabelText = t('mic_processing');
  }

  if (variant === 'floating') {
    const accessibleLabel = speechSupported
      ? labelText
      : t('mic_unavailable');

    return (
      <div className="floating-mic-dock" data-testid="global-mic-dock">
        <div className={`mic-pulse-ring ${isListeningOnly ? 'is-listening' : ''}`}>
          <button
            type="button"
            className={`main-mic-button floating-mic-button ${isListeningOnly ? 'is-listening' : ''} ${isProcessing ? 'is-processing' : ''}`}
            onClick={onMicClick}
            disabled={disabled || isProcessing || !speechSupported}
            aria-label={accessibleLabel}
            aria-pressed={isListening || isSpeaking}
            title={accessibleLabel}
            data-testid="global-mic-button"
          >
            <MicSvgIcon size={28} />
          </button>
        </div>
        <span className="floating-mic-label" data-testid="floating-mic-label">
          {floatingLabelText}
        </span>
      </div>
    );
  }

  return (
    <section className="hero-voice-section" aria-label={t('mic_label')}>
      <div className="mic-button-container">
        {(isSpeaking || isConfirming || isListening) && (
          <div
            className={`voice-status-mirror ${isConfirming ? 'is-confirming' : ''} ${isListening && !isConfirming ? 'is-listening' : ''}`}
            role="status"
            aria-live="polite"
            data-testid="voice-status-mirror"
          >
            {isSpeaking ? (
              <span data-testid="voice-status-speaker"><SpeakerIcon size={42} /></span>
            ) : isConfirming ? (
              <>
                <span data-testid="voice-status-check"><CheckIcon size={56} /></span>
                <span className="voice-status-amount">₹{new Intl.NumberFormat('en-IN').format(draft.amount)}</span>
              </>
            ) : (
              <span data-testid="voice-status-mic"><MicSvgIcon size={42} /></span>
            )}
          </div>
        )}
        <div className={`mic-pulse-ring ${isListeningOnly ? 'is-listening' : ''}`}>
          <button
            type="button"
            className={`main-mic-button ${isListeningOnly ? 'is-listening' : ''} ${isProcessing ? 'is-processing' : ''}`}
            onClick={onMicClick}
            disabled={disabled || isProcessing}
            aria-label={labelText}
            aria-pressed={isListening || isSpeaking}
            title={labelText}
          >
            <MicSvgIcon size={58} />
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

      {recognizedText && (
        <p className="heard-transcript" data-testid="heard-transcript">
          <span>{t('heard_text_label')}</span> {recognizedText}
        </p>
      )}

      <MicExamples />
    </section>
  );
};

export const MicExamples = () => {
  const [showExamples, setShowExamples] = useState(false);

  return (
    <div className="examples-collapsible">
      <button
        type="button"
        className="examples-toggle-btn"
        aria-expanded={showExamples}
        onClick={() => setShowExamples((value) => !value)}
      >
        {t('mic_examples_toggle')}
      </button>
      {showExamples && (
        <div className="voice-helper-card">
          <p className="voice-examples">
            {t('mic_example_1')} • {t('mic_example_2')} • {t('mic_example_3')}
          </p>
        </div>
      )}
    </div>
  );
};
