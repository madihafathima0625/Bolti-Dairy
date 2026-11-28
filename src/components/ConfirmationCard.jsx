import React, { useState } from 'react';
import * as speechOutput from '../lib/speechOutput';
import { t } from '../i18n';
import {
  WorkIcon,
  PaymentIcon,
  AdvanceIcon,
  SpeakerIcon,
  CheckIcon,
  CrossIcon,
} from './Icons';

const formatRupee = (num) => {
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0,
  }).format(num || 0);
};

export const ConfirmationCard = ({
  draft,
  warnings = [],
  onConfirm,
  onEdit,
  onCancel,
}) => {
  const [spokenFallback, setSpokenFallback] = useState('');

  if (!draft) return null;

  const titleKey =
    draft.type === 'payment'
      ? 'confirm_title_payment'
      : draft.type === 'advance'
        ? 'confirm_title_advance'
        : 'confirm_title_work';

  const typeKey =
    draft.type === 'payment'
      ? 'type_payment'
      : draft.type === 'advance'
        ? 'type_advance'
        : 'type_work';

  const TypeIcon =
    draft.type === 'payment'
      ? PaymentIcon
      : draft.type === 'advance'
        ? AdvanceIcon
        : WorkIcon;

  const renderWarningText = (code) => {
    if (code === 'large_amount') {
      return t('warning_large_amount', { amount: formatRupee(draft.amount) });
    }
    return t(`warning_${code}`);
  };

  const handleRepeatAmount = async () => {
    const text = `${t(typeKey)} ₹${draft.amount}`;
    const res = await speechOutput.speak(text, { lang: 'hi-IN' });
    if (res && !res.spoken) {
      setSpokenFallback(text);
    }
  };

  return (
    <section
      className="confirmation-card"
      role="region"
      aria-label={t(titleKey)}
      data-testid="confirmation-card"
    >
      <div className="confirmation-header">
        <span className={`confirmation-type-badge type-${draft.type}`}>
          <TypeIcon size={18} />
          <span>{t(typeKey)}</span>
        </span>
        <h2 className="confirmation-title">{t(titleKey)}</h2>
      </div>

      <div className="confirmation-amount-row">
        <div className="confirmation-amount" data-testid="confirmation-amount">
          ₹{formatRupee(draft.amount)}
        </div>
        <button
          type="button"
          className="speaker-icon-btn"
          onClick={handleRepeatAmount}
          aria-label={t('confirm_speak_repeat')}
          title={t('confirm_speak_repeat')}
        >
          <SpeakerIcon size={22} />
        </button>
      </div>

      {spokenFallback && (
        <p className="tile-spoken-fallback" role="status">
          {spokenFallback}
        </p>
      )}

      <dl className="confirmation-details">
        <div className="confirmation-row">
          <dt>{t('confirm_field_date')}</dt>
          <dd>{draft.date}</dd>
        </div>
        {draft.site && (
          <div className="confirmation-row">
            <dt>{t('confirm_field_site')}</dt>
            <dd>{draft.site}</dd>
          </div>
        )}
        {draft.hours !== undefined && draft.hours !== null && (
          <div className="confirmation-row">
            <dt>{t('confirm_field_hours')}</dt>
            <dd>{draft.hours}</dd>
          </div>
        )}
      </dl>

      {warnings.length > 0 && (
        <ul className="confirmation-warnings" aria-label="चेतावनी">
          {warnings.map((w) => (
            <li key={w} className="confirmation-warning-item">
              {renderWarningText(w)}
            </li>
          ))}
          {warnings.includes('large_amount') && (
            <li className="confirmation-warning-item">
              {t('partner_large_amount_button_only')}
            </li>
          )}
        </ul>
      )}

      <div className="confirmation-big-actions">
        <button
          type="button"
          className="big-icon-btn btn-confirm-green"
          onClick={() => onConfirm()}
          aria-label={t('confirm_btn_save')}
        >
          <CheckIcon size={36} />
          <span className="big-icon-btn-label">{t('confirm_btn_short_save')}</span>
        </button>

        <button
          type="button"
          className="big-icon-btn btn-cancel-red"
          onClick={onCancel}
          aria-label={t('confirm_btn_cancel')}
        >
          <CrossIcon size={36} />
          <span className="big-icon-btn-label">{t('confirm_btn_short_cancel')}</span>
        </button>
      </div>

      <button
        type="button"
        className="action-btn btn-ghost edit-small-btn"
        onClick={onEdit}
      >
        {t('confirm_btn_edit')}
      </button>
    </section>
  );
};
