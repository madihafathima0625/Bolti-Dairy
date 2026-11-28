import React, { useState } from 'react';
import * as speechOutput from '../lib/speechOutput';
import { t } from '../i18n';
import { WorkIcon, PaymentIcon, PendingIcon, SpeakerIcon } from './Icons';

const formatRupee = (num) => {
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0,
  }).format(num || 0);
};

export const FinancialSummary = ({ summary, pendingInfo }) => {
  const [spokenFallback, setSpokenFallback] = useState('');
  const { totalEarned = 0, amountReceived = 0, pendingAmount = 0 } = summary || {};

  const pendingSub =
    pendingInfo?.state === 'settled'
      ? t('card_pending_sub_settled')
      : pendingInfo?.state === 'advance_outstanding'
        ? t('card_pending_sub_advance')
        : t('card_pending_sub');

  const displayPending =
    pendingInfo !== undefined ? pendingInfo.amount : Math.abs(pendingAmount);

  const speakFigure = async (text) => {
    setSpokenFallback('');
    const res = await speechOutput.speak(text, { lang: 'hi-IN' });
    if (res && !res.spoken) {
      setSpokenFallback(text);
    }
  };

  const earnedSpeech = t('tile_speak_earned', { amount: totalEarned });
  const receivedSpeech = t('tile_speak_received', { amount: amountReceived });
  const pendingSpeech =
    pendingInfo?.state === 'settled'
      ? t('tile_speak_pending_settled')
      : pendingInfo?.state === 'advance_outstanding'
        ? t('tile_speak_pending_advance', { amount: displayPending })
        : t('tile_speak_pending_owed', { amount: displayPending });

  return (
    <section className="financial-summary-section" aria-label={t('summary_title')}>
      <div className="summary-cards-grid">
        {/* Tile 1: कमाई */}
        <div className="summary-card card-earned" data-testid="tile-earned">
          <div className="tile-top-row">
            <span className="tile-icon tile-icon-work">
              <WorkIcon size={22} />
            </span>
            <button
              type="button"
              className="speaker-icon-btn"
              onClick={() => speakFigure(earnedSpeech)}
              aria-label={t('tile_speak_btn_label', { label: t('tile_earned_label') })}
            >
              <SpeakerIcon size={20} />
            </button>
          </div>
          <span className="card-badge">{t('tile_earned_label')}</span>
          <div className="card-value tile-amount-large">₹{formatRupee(totalEarned)}</div>
        </div>

        {/* Tile 2: मिले */}
        <div className="summary-card card-received" data-testid="tile-received">
          <div className="tile-top-row">
            <span className="tile-icon tile-icon-payment">
              <PaymentIcon size={22} />
            </span>
            <button
              type="button"
              className="speaker-icon-btn"
              onClick={() => speakFigure(receivedSpeech)}
              aria-label={t('tile_speak_btn_label', { label: t('tile_received_label') })}
            >
              <SpeakerIcon size={20} />
            </button>
          </div>
          <span className="card-badge">{t('tile_received_label')}</span>
          <div className="card-value tile-amount-large">₹{formatRupee(amountReceived)}</div>
        </div>

        {/* Tile 3: बाकी */}
        <div className="summary-card card-pending" data-testid="tile-pending">
          <div className="tile-top-row">
            <span className="tile-icon tile-icon-pending">
              <PendingIcon size={22} />
            </span>
            <button
              type="button"
              className="speaker-icon-btn"
              onClick={() => speakFigure(pendingSpeech)}
              aria-label={t('tile_speak_btn_label', { label: t('tile_pending_label') })}
            >
              <SpeakerIcon size={20} />
            </button>
          </div>
          <span className="card-badge">{t('tile_pending_label')}</span>
          <div className="card-value tile-amount-large">₹{formatRupee(displayPending)}</div>
          <span className="card-subtext">{pendingSub}</span>
        </div>
      </div>

      {spokenFallback && (
        <p className="tile-spoken-fallback" role="status" data-testid="tile-spoken-fallback">
          {spokenFallback}
        </p>
      )}
    </section>
  );
};
