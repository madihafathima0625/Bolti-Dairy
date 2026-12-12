import React, { useEffect, useRef, useState } from 'react';
import { createEntry } from '../lib/ledger';
import { useSpeakOnTransition } from '../hooks/useSpeakOnTransition';
import { t } from '../i18n';

export const EditEntryForm = ({ initialDraft, onSave, onCancel, autoFocus = false }) => {
  const formRef = useRef(null);
  const [type, setType] = useState(initialDraft?.type || 'work');
  const [amount, setAmount] = useState(
    initialDraft?.amount !== undefined && initialDraft?.amount !== null
      ? String(initialDraft.amount)
      : ''
  );
  const [date, setDate] = useState(initialDraft?.date || '');
  const [site, setSite] = useState(initialDraft?.site || '');
  const [note, setNote] = useState(initialDraft?.note || '');
  const [hours, setHours] = useState(
    initialDraft?.hours !== undefined && initialDraft?.hours !== null
      ? String(initialDraft.hours)
      : ''
  );
  const [days, setDays] = useState(
    initialDraft?.days !== undefined && initialDraft?.days !== null
      ? String(initialDraft.days)
      : ''
  );
  const [rate, setRate] = useState(
    initialDraft?.rate !== undefined && initialDraft?.rate !== null
      ? String(initialDraft.rate)
      : ''
  );
  const [validationError, setValidationError] = useState('');
  const spokenValidationError = /[A-Za-z]/.test(validationError)
    ? t('edit_validation_error_spoken')
    : validationError;
  useSpeakOnTransition(validationError
    ? [{ id: 'edit-validation', text: spokenValidationError }]
    : []);

  useEffect(() => {
    if (!autoFocus || !formRef.current) return;
    formRef.current.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    formRef.current.querySelector('select, input, textarea')?.focus();
  }, [autoFocus]);

  const handleSubmit = (e) => {
    e.preventDefault();
    setValidationError('');

    const parsedAmount = Number(amount);
    const hasHours = hours.trim() !== '';
    const hasDays = days.trim() !== '';
    const hasRate = rate.trim() !== '';
    const parsedDays = Number(days);
    const parsedRate = Number(rate);
    const pairAmount = hasDays && hasRate
      ? parsedDays * parsedRate
      : parsedAmount;
    const candidate = {
      type,
      amount: type === 'work' && hasDays && hasRate ? pairAmount : parsedAmount,
      date: date.trim(),
      site: site.trim(),
      note: note.trim(),
      ...(hasHours ? { hours: Number(hours) } : {}),
      ...(type === 'work' && hasDays && hasRate
        ? { days: parsedDays, rate: parsedRate }
        : {}),
    };

    const check = createEntry(candidate);
    if (!check.ok) {
      setValidationError(check.error);
      return;
    }

    const hadInitialHours =
      initialDraft?.hours !== undefined && initialDraft?.hours !== null;
    const hadInitialPair =
      initialDraft?.days !== undefined && initialDraft?.rate !== undefined;
    onSave({
      ...candidate,
      ...(!hasHours && hadInitialHours ? { hours: null } : {}),
      ...(!hasDays && !hasRate && hadInitialPair ? { days: null, rate: null } : {}),
    });
  };

  return (
    <form ref={formRef} className="edit-entry-form" onSubmit={handleSubmit} noValidate>
      <h2 className="edit-form-title">{t('edit_title')}</h2>

      <div className="form-field">
        <label htmlFor="edit-type">{t('edit_type_label')}</label>
        <select
          id="edit-type"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          <option value="work">{t('type_work')}</option>
          <option value="payment">{t('type_payment')}</option>
          <option value="advance">{t('type_advance')}</option>
        </select>
      </div>

      <div className="form-field">
        <label htmlFor="edit-amount">{t('edit_amount_label')}</label>
        <input
          id="edit-amount"
          type="number"
          inputMode="numeric"
          min="1"
          step="1"
          placeholder={t('edit_amount_placeholder')}
          value={amount}
          onChange={(e) => {
            setAmount(e.target.value);
            setDays('');
            setRate('');
          }}
          required
        />
      </div>

      {type === 'work' && (
        <>
          <div className="form-field">
            <label htmlFor="edit-days">{t('edit_days_label')}</label>
            <input
              id="edit-days"
              type="number"
              inputMode="numeric"
              min="1"
              max="366"
              step="1"
              placeholder={t('edit_days_placeholder')}
              value={days}
              onChange={(e) => {
                const nextDays = e.target.value;
                setDays(nextDays);
                if (nextDays !== '' && rate !== '') {
                  setAmount(String(Number(nextDays) * Number(rate)));
                }
              }}
            />
          </div>
          <div className="form-field">
            <label htmlFor="edit-rate">{t('edit_rate_label')}</label>
            <input
              id="edit-rate"
              type="number"
              inputMode="numeric"
              min="1"
              step="1"
              placeholder={t('edit_rate_placeholder')}
              value={rate}
              onChange={(e) => {
                const nextRate = e.target.value;
                setRate(nextRate);
                if (nextRate !== '' && days !== '') {
                  setAmount(String(Number(days) * Number(nextRate)));
                }
              }}
            />
          </div>
        </>
      )}

      <div className="form-field">
        <label htmlFor="edit-date">{t('edit_date_label')}</label>
        <input
          id="edit-date"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          required
        />
      </div>

      <div className="form-field">
        <label htmlFor="edit-site">{t('edit_site_label')}</label>
        <input
          id="edit-site"
          type="text"
          placeholder={t('edit_site_placeholder')}
          value={site}
          onChange={(e) => setSite(e.target.value)}
        />
      </div>

      <div className="form-field">
        <label htmlFor="edit-hours">{t('edit_hours_label')}</label>
        <input
          id="edit-hours"
          type="number"
          inputMode="decimal"
          min="0"
          step="0.5"
          placeholder={t('edit_hours_placeholder')}
          value={hours}
          onChange={(e) => setHours(e.target.value)}
        />
      </div>

      <div className="form-field">
        <label htmlFor="edit-note">{t('edit_note_label')}</label>
        <input
          id="edit-note"
          type="text"
          placeholder={t('edit_note_placeholder')}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>

      {validationError && (
        <p className="form-error" role="alert">
          {validationError}
        </p>
      )}

      <div className="confirmation-actions">
        <button type="submit" className="action-btn btn-primary">
          {t('edit_btn_save')}
        </button>
        <button type="button" className="action-btn btn-ghost" onClick={onCancel}>
          {t('edit_btn_cancel')}
        </button>
      </div>
    </form>
  );
};
