import React from 'react';
import { t } from '../i18n';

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

  const renderWarningText = (code) => {
    if (code === 'large_amount') {
      return t('warning_large_amount', { amount: formatRupee(draft.amount) });
    }
    return t(`warning_${code}`);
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
          {t(typeKey)}
        </span>
        <h2 className="confirmation-title">{t(titleKey)}</h2>
      </div>

      <div className="confirmation-amount" data-testid="confirmation-amount">
        ₹{formatRupee(draft.amount)}
      </div>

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

      <div className="confirmation-actions">
        <button
          type="button"
          className="action-btn btn-primary"
          onClick={() => onConfirm()}
        >
          {t('confirm_btn_save')}
        </button>
        <button
          type="button"
          className="action-btn btn-secondary"
          onClick={onEdit}
        >
          {t('confirm_btn_edit')}
        </button>
        <button
          type="button"
          className="action-btn btn-ghost"
          onClick={onCancel}
        >
          {t('confirm_btn_cancel')}
        </button>
      </div>
    </section>
  );
};
