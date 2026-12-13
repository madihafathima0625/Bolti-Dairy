import React, { useState } from 'react';
import * as speechOutput from '../lib/speechOutput';
import { getSpeechLang, t } from '../i18n';
import {
  WorkIcon,
  PaymentIcon,
  PendingIcon,
  AdvanceIcon,
  CheckIcon,
  SpeakerIcon,
} from './Icons';

const formatRupee = (num) => {
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0,
  }).format(num || 0);
};

export const FinancialSummary = ({
  summary,
  pendingInfo,
  hasEntries = true,
  testIdPrefix = 'tile',
  labels = {
    earned: 'tile_earned_label',
    received: 'tile_received_label',
    pending: 'tile_pending_label',
  },
}) => {
  const [spokenFallback, setSpokenFallback] = useState('');
  const { totalEarned = 0, amountReceived = 0, pendingAmount = 0 } = summary || {};

  const pendingState =
    pendingInfo?.state ??
    (pendingAmount === 0
      ? 'settled'
      : pendingAmount < 0
        ? 'advance_outstanding'
        : 'owed_to_worker');

  const displayPending =
    pendingInfo !== undefined ? pendingInfo.amount : Math.abs(pendingAmount);

  const isEmptyState = !hasEntries && pendingState === 'settled';
  const pendingBalanceKey = isEmptyState
    ? 'balance_no_entries'
    : pendingState === 'settled'
      ? 'balance_settled'
      : pendingState === 'advance_outstanding'
        ? 'balance_advance_outstanding'
        : 'balance_owed_to_worker';
  const pendingSub = t(pendingBalanceKey, {
    amount: formatRupee(displayPending),
  });
  const PendingStatusIcon =
    pendingState === 'settled'
      ? CheckIcon
      : pendingState === 'advance_outstanding'
        ? AdvanceIcon
        : PendingIcon;
  const pendingCardState =
    pendingState === 'settled'
      ? 'settled'
      : pendingState === 'advance_outstanding'
        ? 'advance'
        : 'owed';

  const speakFigure = async (text) => {
    setSpokenFallback('');
    const res = await speechOutput.speak(text, { lang: getSpeechLang() });
    if (res && !res.spoken && res.reason !== 'cancelled') {
      setSpokenFallback(text);
    }
  };

  const earnedSpeech = t('tile_speak_earned', { amount: totalEarned });
  const receivedSpeech = t('tile_speak_received', { amount: amountReceived });
  const pendingSpeech = t(
    isEmptyState
      ? 'balance_no_entries'
      : pendingState === 'settled'
        ? 'tile_speak_pending_settled'
        : pendingState === 'advance_outstanding'
          ? 'tile_speak_pending_advance'
          : 'tile_speak_pending_owed',
    { amount: displayPending }
  );

  return (
    <section className="financial-summary-section" aria-label={t('summary_title')}>
      <div className="summary-cards-grid">
        {/* Tile 1: कमाई */}
        <div className="summary-card card-earned" data-testid={`${testIdPrefix}-earned`}>
          <div className="tile-top-row">
            <span className="tile-icon tile-icon-work">
              <WorkIcon size={22} />
            </span>
            <button
              type="button"
              className="speaker-icon-btn"
              onClick={() => speakFigure(earnedSpeech)}
              aria-label={t('tile_speak_btn_label', { label: t(labels.earned) })}
            >
              <SpeakerIcon size={20} />
            </button>
          </div>
          <span className="card-badge">{t(labels.earned)}</span>
          <div className="card-value tile-amount-large">₹{formatRupee(totalEarned)}</div>
        </div>

        {/* Tile 2: मिले */}
        <div className="summary-card card-received" data-testid={`${testIdPrefix}-received`}>
          <div className="tile-top-row">
            <span className="tile-icon tile-icon-payment">
              <PaymentIcon size={22} />
            </span>
            <button
              type="button"
              className="speaker-icon-btn"
              onClick={() => speakFigure(receivedSpeech)}
              aria-label={t('tile_speak_btn_label', { label: t(labels.received) })}
            >
              <SpeakerIcon size={20} />
            </button>
          </div>
          <span className="card-badge">{t(labels.received)}</span>
          <div className="card-value tile-amount-large">₹{formatRupee(amountReceived)}</div>
        </div>

        {/* Tile 3: बाकी */}
        <div
          className={`summary-card card-pending card-pending-${pendingCardState}`}
          data-testid={`${testIdPrefix}-pending`}
        >
          <div className="tile-top-row">
            <span className={`tile-icon tile-icon-pending tile-icon-pending-${pendingCardState}`}>
              <PendingStatusIcon size={22} />
            </span>
            <button
              type="button"
              className="speaker-icon-btn"
              onClick={() => speakFigure(pendingSpeech)}
              aria-label={t('tile_speak_btn_label', { label: t(labels.pending) })}
            >
              <SpeakerIcon size={20} />
            </button>
          </div>
          <span className="card-badge">{t(labels.pending)}</span>
          <div className="card-value tile-amount-large" data-testid={`${testIdPrefix}-pending-amount`}>
            ₹{formatRupee(displayPending)}
          </div>
          <span className="card-subtext" data-testid={`${testIdPrefix}-pending-status`}>
            {pendingSub}
          </span>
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
