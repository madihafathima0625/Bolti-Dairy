import React from 'react';
import { t } from '../i18n';

const formatRupee = (num) => {
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0,
  }).format(num || 0);
};

export const FinancialSummary = ({ summary, pendingInfo }) => {
  const { totalEarned = 0, amountReceived = 0, pendingAmount = 0 } = summary || {};

  const pendingSub =
    pendingInfo?.state === 'settled'
      ? t('card_pending_sub_settled')
      : pendingInfo?.state === 'advance_outstanding'
        ? t('card_pending_sub_advance')
        : t('card_pending_sub');

  const displayPending =
    pendingInfo !== undefined ? pendingInfo.amount : Math.abs(pendingAmount);

  return (
    <section className="financial-summary-section" aria-label={t('summary_title')}>
      <div className="section-heading-row">
        <h2 className="section-title">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="1" x2="12" y2="23"></line>
            <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path>
          </svg>
          {t('summary_title')}
        </h2>
      </div>

      <div className="summary-cards-grid">
        <div className="summary-card card-earned">
          <span className="card-badge">{t('card_earned_label')}</span>
          <div className="card-value">₹{formatRupee(totalEarned)}</div>
          <span className="card-subtext">{t('card_earned_sub')}</span>
        </div>

        <div className="summary-card card-received">
          <span className="card-badge">{t('card_received_label')}</span>
          <div className="card-value">₹{formatRupee(amountReceived)}</div>
          <span className="card-subtext">{t('card_received_sub')}</span>
        </div>

        <div className="summary-card card-pending">
          <span className="card-badge">{t('card_pending_label')}</span>
          <div className="card-value">₹{formatRupee(displayPending)}</div>
          <span className="card-subtext">{pendingSub}</span>
        </div>
      </div>
    </section>
  );
};
