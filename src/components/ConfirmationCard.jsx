import React, { useState } from 'react';
import * as speechOutput from '../lib/speechOutput';
import { formatReadableDate, getLocalDateString } from '../lib/localDate';
import { getLocale, getSpeechLang, t } from '../i18n';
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
  readbackText = '',
  today = getLocalDateString(),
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

  const confirmationTypeKey =
    draft.type === 'payment'
      ? 'confirm_type_payment'
      : draft.type === 'advance'
        ? 'confirm_type_advance'
        : 'confirm_type_work';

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

  const locale = getLocale();
  const displayDate = formatReadableDate(draft.date, today, locale);

  const handleRepeatSummary = async () => {
    const text =
      readbackText ||
      (draft.days !== undefined && draft.rate !== undefined
        ? t('readback_agreed_work', {
          date: displayDate,
          days: draft.days,
          rate: formatRupee(draft.rate),
          amount: formatRupee(draft.amount),
        })
        : `${t('confirm_field_type')}: ${t(confirmationTypeKey)}, ${t('confirm_field_amount')} ₹${formatRupee(draft.amount)}, ${t('confirm_field_date')} ${displayDate}, ${t('confirm_field_site')} ${draft.site || t('confirm_site_missing')}. ${t('confirm_readback_question')}`);
    const res = await speechOutput.speak(text, { lang: getSpeechLang(locale) });
    if (res && !res.spoken && res.reason !== 'cancelled') {
      setSpokenFallback(text);
    }
  };

  return (
    <section
      className="confirmation-card"
      role="region"
      aria-label={t(titleKey)}
      lang={locale}
      data-testid="confirmation-card"
    >
      <div className="confirmation-header">
        <span className="confirmation-field-label">{t('confirm_field_type')}</span>
        <span className={`confirmation-type-badge type-${draft.type}`}>
          <TypeIcon size={18} />
          <span>{t(confirmationTypeKey)}</span>
        </span>
      </div>

      <div className="confirmation-amount-row">
        <span className="confirmation-field-label">{t('confirm_field_amount')}</span>
        <div className="confirmation-amount-group">
          <div className="confirmation-amount" data-testid="confirmation-amount">
            ₹{formatRupee(draft.amount)}
          </div>
          <button
            type="button"
            className="speaker-icon-btn"
            onClick={handleRepeatSummary}
            aria-label={t('confirm_speak_repeat')}
            title={t('confirm_speak_repeat')}
          >
            <SpeakerIcon size={22} />
          </button>
        </div>
      </div>

      {spokenFallback && (
        <p className="tile-spoken-fallback" role="status">
          {spokenFallback}
        </p>
      )}

      <dl className="confirmation-details">
        <div className="confirmation-row">
          <dt>{t('confirm_field_date')}</dt>
          <dd>{displayDate}</dd>
        </div>
        <div className="confirmation-row">
          <dt>{t('confirm_field_site')}</dt>
          <dd>{draft.site || t('confirm_site_missing')}</dd>
        </div>
        {draft.hours !== undefined && draft.hours !== null && (
          <div className="confirmation-row">
            <dt>{t('confirm_field_hours')}</dt>
            <dd>{draft.hours}</dd>
          </div>
        )}
        {draft.days !== undefined && draft.rate !== undefined && (
          <div className="confirmation-row"><dt>{t('edit_days_label')}</dt><dd>{t('confirm_agreed_details', { days: draft.days, rate: formatRupee(draft.rate) })}</dd></div>
        )}
      </dl>

      {warnings.length > 0 && (
        <ul className="confirmation-warnings" aria-label={t('confirmation_warnings_label')}>
          {warnings.map((w) => (
            <li key={w} className="confirmation-warning-item">
              {renderWarningText(w)}
            </li>
          ))}
          {warnings.includes('large_amount') && (
            <li className="confirmation-warning-item">
              {t('large_amount_voice_confirmation')}
            </li>
          )}
        </ul>
      )}

      <p className="confirmation-question">{t('confirm_readback_question')}</p>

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
