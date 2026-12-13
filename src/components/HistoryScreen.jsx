import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  pendingStatus,
  sortedByDateDesc,
  totalEarned,
  totalReceived,
} from '../lib/ledger';
import { filterHistoryEntries } from '../lib/history';
import { exportJson, importJson } from '../lib/storage';
import { formatReadableDate, getLocalDateString } from '../lib/localDate';
import { parseConfirmation } from '../lib/parser';
import { useSpeakOnTransition } from '../hooks/useSpeakOnTransition';
import { siteKey } from '../lib/siteMatch';
import * as speechInput from '../lib/speechInput';
import * as speechOutput from '../lib/speechOutput';
import { EditEntryForm } from './EditEntryForm';
import { getLocale, getSpeechLang, t } from '../i18n';
import {
  WorkIcon,
  PaymentIcon,
  AdvanceIcon,
  EditIcon,
  DeleteIcon,
  DownloadIcon,
  RestoreIcon,
  SpeakerIcon,
  MicSvgIcon,
  CheckIcon,
  CrossIcon,
} from './Icons';

const DELETE_CONFIRM_TIMEOUT_MS = 30000;

const formatRupee = (num) => {
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0,
  }).format(num || 0);
};

function groupEntriesByDate(entries) {
  const sorted = sortedByDateDesc(entries);
  const groups = [];
  let currentGroup = null;

  for (const entry of sorted) {
    if (!currentGroup || currentGroup.date !== entry.date) {
      currentGroup = { date: entry.date, items: [] };
      groups.push(currentGroup);
    }
    currentGroup.items.push(entry);
  }
  return groups;
}

export const HistoryScreen = ({
  entries = [],
  onUpdateEntry,
  onDeleteEntry,
  onImportEntries,
  selectedType = 'all',
  onSelectedTypeChange,
  selectedSite = '',
  onSelectedSiteChange,
  selectedPeriod = 'all',
  onSelectedPeriodChange,
  selectedDateRange = null,
  onSelectedDateRangeChange,
  voiceDeleteId = null,
  voiceEditRequest = null,
  onClearVoiceEditRequest,
  voiceSelectedEntryId = null,
  onNoticeChange,
}) => {
  const [editingEntry, setEditingEntry] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [pendingImport, setPendingImport] = useState(null); // Array<entry> | null
  const [restoreBackupReady, setRestoreBackupReady] = useState(false);
  const [importError, setImportError] = useState('');
  const [importSuccess, setImportSuccess] = useState('');
  const [deleteOutcomeText, setDeleteOutcomeText] = useState('');
  const [backupSpeechFallback, setBackupSpeechFallback] = useState('');
  const [deleteVoiceMessage, setDeleteVoiceMessage] = useState('');
  const [isDeleteListening, setIsDeleteListening] = useState(false);
  const [deleteSpeechPlaying, setDeleteSpeechPlaying] = useState(false);
  const [localType, setLocalType] = useState('all');
  const [localSite, setLocalSite] = useState('');
  const [localPeriod, setLocalPeriod] = useState('all');
  const [localDateRange, setLocalDateRange] = useState(null);
  const effectiveType = onSelectedTypeChange ? selectedType : localType;
  const effectiveSite = onSelectedSiteChange ? selectedSite : localSite;
  const effectivePeriod = onSelectedPeriodChange ? selectedPeriod : localPeriod;
  const effectiveDateRange = onSelectedDateRangeChange ? selectedDateRange : localDateRange;
  const fileInputRef = useRef(null);
  const keepDeleteButtonRef = useRef(null);
  const deleteTimeoutRef = useRef(null);
  const entriesRef = useRef(entries);
  const suppressDeletePromptRef = useRef(false);
  entriesRef.current = entries;
  const lastVoiceEditNonceRef = useRef(null);

  const sites = useMemo(() => {
    const map = new Map();
    sortedByDateDesc(entries).forEach((entry) => {
      const site = (entry.site || '').trim();
      if (!site) return;
      const key = siteKey(site);
      const bucket = key.length >= 2 ? key : site.toLowerCase();
      if (!map.has(bucket)) map.set(bucket, site);
    });
    return Array.from(map.values());
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const today = new Date();
    const todayStr = [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, '0'),
      String(today.getDate()).padStart(2, '0'),
    ].join('-');

    return filterHistoryEntries(entries, {
      type: effectiveType,
      site: effectiveSite,
      period: effectivePeriod,
      dateRange: effectiveDateRange,
    }, todayStr);
  }, [entries, effectiveType, effectiveSite, effectivePeriod, effectiveDateRange]);

  const groups = groupEntriesByDate(filteredEntries);
  const getDeleteConfirmText = (entry) => {
    const type = entry.type === 'work'
      ? t('history_type_work')
      : entry.type === 'payment'
        ? t('history_type_payment')
        : t('history_type_advance');
    return t('history_delete_confirm_q', {
      type,
      date: formatReadableDate(entry.date, undefined, getLocale()),
      amount: formatRupee(entry.amount),
    });
  };
  useEffect(() => {
    if (!voiceSelectedEntryId) return;
    const row = document.querySelector(`[data-testid="history-row-${CSS.escape(voiceSelectedEntryId)}"]`);
    row?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  }, [voiceSelectedEntryId]);
  const importantMessages = [];
  if (pendingImport) {
    importantMessages.push({
      id: 'restore-confirm',
      text: `${t('history_import_confirm_q', { count: pendingImport.length })} ${t('history_restore_backup_required')}`,
    });
  }
  if (importSuccess) {
    importantMessages.push({ id: 'restore-success', text: importSuccess });
  }
  if (importError) {
    importantMessages.push({ id: 'restore-error', text: importError });
  }
  if (deleteOutcomeText) {
    importantMessages.push({ id: 'manual-delete-outcome', text: deleteOutcomeText });
  }
  useSpeakOnTransition(importantMessages);
  useEffect(() => {
    let notice = null;
    if (importError) {
      notice = {
        id: `restore-error:${importError}`,
        text: importError,
        speechText: importError,
        type: 'error',
        testId: 'import-error',
      };
    } else if (importSuccess) {
      notice = {
        id: `restore-success:${importSuccess}`,
        text: importSuccess,
        speechText: importSuccess,
        type: 'outcome',
        testId: 'import-success',
      };
    } else if (deleteOutcomeText) {
      notice = {
        id: `delete-outcome:${deleteOutcomeText}`,
        text: deleteOutcomeText,
        speechText: deleteOutcomeText,
        type: 'outcome',
        testId: 'manual-delete-outcome',
      };
    }
    onNoticeChange?.(notice);
    return () => onNoticeChange?.(null);
  }, [deleteOutcomeText, importError, importSuccess, onNoticeChange]);

  const resetDeleteTimer = () => {
    if (deleteTimeoutRef.current !== null) {
      clearTimeout(deleteTimeoutRef.current);
      deleteTimeoutRef.current = null;
    }
    if (isDeleteListening || deleteSpeechPlaying) {
      return;
    }
    deleteTimeoutRef.current = setTimeout(
      () => setConfirmDeleteId(null),
      DELETE_CONFIRM_TIMEOUT_MS
    );
  };

  useEffect(() => {
    if (!confirmDeleteId) return undefined;

    setDeleteVoiceMessage('');
    setIsDeleteListening(false);
    keepDeleteButtonRef.current?.focus();
    const confirmingEntry = entriesRef.current.find((entry) => entry.id === confirmDeleteId);
    const confirmText = confirmingEntry
      ? getDeleteConfirmText(confirmingEntry)
      : t('history_delete_confirm_q', { type: t('history_type_work'), date: '', amount: '' });
    if (suppressDeletePromptRef.current) {
      suppressDeletePromptRef.current = false;
      setDeleteSpeechPlaying(false);
    } else {
      setDeleteSpeechPlaying(true);
      speechOutput.speak(confirmText, { lang: getSpeechLang() }).finally(() => {
        setDeleteSpeechPlaying(false);
      });
    }
    resetDeleteTimer();

    return () => {
      if (deleteTimeoutRef.current !== null) {
        clearTimeout(deleteTimeoutRef.current);
        deleteTimeoutRef.current = null;
      }
      speechInput.abort();
    };
  }, [confirmDeleteId]);

  useEffect(() => {
    if (voiceDeleteId?.id) {
      setConfirmDeleteId(voiceDeleteId.id);
    } else {
      setConfirmDeleteId(null);
    }
  }, [voiceDeleteId]);

  useEffect(() => {
    if (!confirmDeleteId) return;
    if (isDeleteListening || deleteSpeechPlaying) {
      if (deleteTimeoutRef.current !== null) {
        clearTimeout(deleteTimeoutRef.current);
        deleteTimeoutRef.current = null;
      }
    } else {
      resetDeleteTimer();
    }
  }, [confirmDeleteId, isDeleteListening, deleteSpeechPlaying]);

  useEffect(() => {
    if (!confirmDeleteId) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setConfirmDeleteId(null);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [confirmDeleteId]);

  useEffect(() => {
    if (!pendingImport) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setPendingImport(null);
        setRestoreBackupReady(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [pendingImport]);

  useEffect(() => {
    if (confirmDeleteId && !entries.some((item) => item.id === confirmDeleteId)) {
      setConfirmDeleteId(null);
    }
    if (editingEntry && !entries.some((item) => item.id === editingEntry.id)) {
      setEditingEntry(null);
    }
  }, [confirmDeleteId, editingEntry, entries]);

  useEffect(() => {
    if (!voiceEditRequest) {
      setEditingEntry((current) => (current?.__fromVoiceEdit ? null : current));
      return;
    }
    if (voiceEditRequest.nonce === lastVoiceEditNonceRef.current) return;
    lastVoiceEditNonceRef.current = voiceEditRequest.nonce;
    const entry = entriesRef.current.find((item) => item.id === voiceEditRequest.id);
    if (entry) {
      setEditingEntry({ ...entry, ...voiceEditRequest.changes, __fromVoiceEdit: true });
    }
  }, [voiceEditRequest]);

  const speakBackupExplanation = async (text) => {
    setBackupSpeechFallback('');
    const result = await speechOutput.speak(text, { lang: getSpeechLang() });
    if (!result.spoken && result.reason !== 'cancelled') {
      setBackupSpeechFallback(text);
    }
  };

  const speakVisibleSummary = async () => {
    const speechLang = getSpeechLang();
    const sentenceEnd = getLocale() === 'en' ? '.' : '।';
    if (!filteredEntries.length) {
      await speechOutput.speak(t('history_voice_empty'), { lang: speechLang });
      return;
    }
    const balance = pendingStatus(filteredEntries);
    const balanceText = balance.state === 'settled'
      ? t('balance_settled')
      : balance.state === 'advance_outstanding'
        ? t('balance_advance_outstanding', { amount: balance.amount })
        : t('balance_owed_to_worker', { amount: balance.amount });
    const entryTexts = filteredEntries.slice(0, 5).map((entry) => {
      const type = entry.type === 'work'
        ? t('history_type_work')
        : entry.type === 'payment'
          ? t('history_type_payment')
          : t('history_type_advance');
      return t('history_summary_entry', {
        date: entry.date,
        site: entry.site || t('history_voice_no_site'),
        type,
        amount: entry.amount,
      });
    });
    const summaryParts = [
      t('history_voice_show_count', { count: filteredEntries.length }),
      t('history_voice_show_earned', { amount: totalEarned(filteredEntries) }),
      t('history_voice_show_received', { amount: totalReceived(filteredEntries) }),
      balanceText,
      ...entryTexts.map((text) => `${text}${sentenceEnd}`),
    ];
    if (filteredEntries.length > 5) {
      summaryParts.push(t('history_voice_remaining_entries', {
        count: filteredEntries.length - 5,
      }));
    }
    await speechOutput.speak(summaryParts.join(' '), { lang: speechLang });
  };

  const startDeleteVoiceConfirmation = () => {
    if (!confirmDeleteId) return;
    setDeleteVoiceMessage('');
    resetDeleteTimer();
    const started = speechInput.start({
      lang: getSpeechLang(),
      onFinal: (transcript) => {
        setIsDeleteListening(false);
        if (parseConfirmation(transcript) === 'yes') {
          onDeleteEntry(confirmDeleteId);
          setDeleteOutcomeText(t('history_manual_delete_done'));
        }
        setConfirmDeleteId(null);
      },
      onError: () => {
        setIsDeleteListening(false);
        setDeleteVoiceMessage(t('history_delete_voice_error'));
      },
      onEnd: () => setIsDeleteListening(false),
    });
    setIsDeleteListening(started);
  };

  const handleDownloadBackup = () => {
    const json = exportJson(entries);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const todayStr = getLocalDateString();
    a.href = url;
    a.download = `bolti-diary-backup-${todayStr}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setRestoreBackupReady(true);
  };

  const handleFileChange = async (e) => {
    setImportError('');
    setImportSuccess('');
    setPendingImport(null);
    setRestoreBackupReady(false);

    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (ev) => resolve(ev.target.result);
        reader.onerror = () => reject(new Error('Read error'));
        reader.readAsText(file);
      });
      const result = importJson(text);
      if (!result.ok) {
        setImportError(t('history_import_error'));
      } else {
        setPendingImport(result.entries);
      }
    } catch {
      setImportError(t('history_import_error'));
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleConfirmImport = () => {
    if (!pendingImport) return;
    const saved = onImportEntries(pendingImport);
    if (saved === true) {
      setImportSuccess(t('history_import_success', { count: pendingImport.length }));
    } else {
      setImportError(t('history_import_not_saved'));
    }
    setPendingImport(null);
  };

  return (
    <div className="history-screen" data-testid="history-screen">
      <div className="section-heading-row">
        <h2 className="section-title">{t('history_title')}</h2>
      </div>

      <section className="history-filter-card" aria-label={t('history_filter_title')}>
        <div className="history-filter-grid">
          <div className="form-field">
            <label htmlFor="history-type-filter">{t('history_filter_type')}</label>
            <select
              id="history-type-filter"
              value={effectiveType}
              onChange={(event) => onSelectedTypeChange
                ? onSelectedTypeChange(event.target.value)
                : setLocalType(event.target.value)}
            >
              <option value="all">{t('history_filter_all_types')}</option>
              <option value="work">{t('history_type_work')}</option>
              <option value="payment">{t('history_type_payment')}</option>
              <option value="advance">{t('history_type_advance')}</option>
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="history-site-filter">{t('history_filter_site')}</label>
            <select
              id="history-site-filter"
              value={effectiveSite}
              onChange={(event) => onSelectedSiteChange
                ? onSelectedSiteChange(event.target.value)
                : setLocalSite(event.target.value)}
            >
              <option value="">{t('history_filter_all_sites')}</option>
              {effectiveSite && !sites.some((site) => siteKey(site) === siteKey(effectiveSite)) && (
                <option value={effectiveSite}>{effectiveSite}</option>
              )}
              {sites.map((site) => (
                <option key={site} value={site}>{site}</option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="history-period-filter">{t('history_filter_period')}</label>
            <select
              id="history-period-filter"
              value={effectiveDateRange ? 'custom' : effectivePeriod}
              onChange={(event) => {
                if (onSelectedDateRangeChange) onSelectedDateRangeChange(null);
                else setLocalDateRange(null);
                if (onSelectedPeriodChange) onSelectedPeriodChange(event.target.value);
                else setLocalPeriod(event.target.value);
              }}
            >
              <option value="all">{t('history_period_all')}</option>
              <option value="today">{t('history_period_today')}</option>
              <option value="week">{t('history_period_week')}</option>
              <option value="month">{t('history_period_month')}</option>
              <option value="last-month">{t('history_period_last_month')}</option>
              {effectiveDateRange && (
                <option value="custom">
                  {t('query_period_range', effectiveDateRange)}
                </option>
              )}
            </select>
          </div>
        </div>
        <button
          type="button"
          className="action-btn btn-secondary history-summary-btn"
          data-speech-action="true"
          onClick={speakVisibleSummary}
        >
          <SpeakerIcon size={22} />
          <span>{t('history_listen_summary')}</span>
        </button>
      </section>

      <section className="backup-cards" aria-label={t('history_backup_download')}>
        <article className="backup-card">
          <div className="backup-card-heading">
            <span className="backup-card-icon backup-download-icon"><DownloadIcon size={28} /></span>
            <h3>{t('history_backup_download')}</h3>
          </div>
          <p>{t('history_backup_download_help')}</p>
          <div className="backup-card-actions">
            <button type="button" className="action-btn btn-secondary" onClick={handleDownloadBackup}>
              <DownloadIcon size={20} />
              <span>{t('history_backup_download')}</span>
            </button>
            <button
              type="button"
              className="speaker-icon-btn"
              aria-label={t('history_backup_download_speak')}
              onClick={() => speakBackupExplanation(t('history_backup_download_help'))}
            >
              <SpeakerIcon size={20} />
            </button>
          </div>
        </article>

        <article className="backup-card">
          <div className="backup-card-heading">
            <span className="backup-card-icon backup-restore-icon"><RestoreIcon size={28} /></span>
            <h3>{t('history_backup_restore')}</h3>
          </div>
          <p>{t('history_backup_restore_help')}</p>
          <div className="backup-card-actions">
            <button
              type="button"
              className="action-btn btn-ghost"
              onClick={() => fileInputRef.current?.click()}
            >
              <RestoreIcon size={20} />
              <span>{t('history_backup_restore')}</span>
            </button>
            <button
              type="button"
              className="speaker-icon-btn"
              aria-label={t('history_backup_restore_speak')}
              onClick={() => speakBackupExplanation(t('history_backup_restore_help'))}
            >
              <SpeakerIcon size={20} />
            </button>
          </div>
        </article>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          data-testid="backup-file-input"
          aria-label={t('history_backup_restore')}
          onChange={handleFileChange}
        />
      </section>

      {backupSpeechFallback && (
        <p className="tile-spoken-fallback" role="status">{backupSpeechFallback}</p>
      )}

      {!onNoticeChange && importError && (
        <div className="error-banner" role="alert" data-testid="import-error">
          <p>{importError}</p>
        </div>
      )}
      {!onNoticeChange && importSuccess && (
        <div className="answer-card" role="status" data-testid="import-success">
          <p className="answer-text">{importSuccess}</p>
        </div>
      )}
      {!onNoticeChange && deleteOutcomeText && (
        <p className="tile-spoken-fallback" role="status" data-testid="manual-delete-outcome">
          {deleteOutcomeText}
        </p>
      )}

      {pendingImport && (
        <div
          className="clarification-card"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="restore-title"
          aria-describedby="restore-description"
          data-testid="import-confirm-dialog"
        >
          <p id="restore-title" className="clarification-question">
            {t('history_import_confirm_q', { count: pendingImport.length })}
          </p>
          <p id="restore-description">
            {t('history_restore_backup_required')}
          </p>
          {!restoreBackupReady && (
            <button
              type="button"
              className="action-btn btn-secondary"
              onClick={handleDownloadBackup}
            >
              {t('history_backup_download')}
            </button>
          )}
          <div className="confirmation-actions">
            {restoreBackupReady && (
              <button
                type="button"
                className="action-btn btn-primary"
                onClick={handleConfirmImport}
              >
                {t('history_import_confirm_yes')}
              </button>
            )}
            <button
              type="button"
              className="action-btn btn-ghost"
              onClick={() => {
                setPendingImport(null);
                setRestoreBackupReady(false);
              }}
            >
              {t('history_import_confirm_no')}
            </button>
          </div>
        </div>
      )}

      {editingEntry && (
        <EditEntryForm
          initialDraft={editingEntry}
          autoFocus={!editingEntry.__fromVoiceEdit}
          onSave={(edited) => {
            onUpdateEntry(editingEntry.id, edited);
            setEditingEntry(null);
            onClearVoiceEditRequest?.();
          }}
          onCancel={() => {
            setEditingEntry(null);
            onClearVoiceEditRequest?.();
          }}
        />
      )}

      {groups.length === 0 ? (
        <div className="empty-state" data-testid="history-empty">
          <p className="empty-title">{t('history_empty_title')}</p>
          <p className="empty-desc">{t('history_empty_desc')}</p>
        </div>
      ) : (
        <div className="history-groups">
          {groups.map((group) => (
            <section key={group.date} className="history-date-group">
              <h3 className="history-date-heading">{formatReadableDate(group.date, undefined, getLocale())}</h3>
              <div className="history-items-list">
                {group.items.map((item) => {
                  const isWork = item.type === 'work';
                  const isPayment = item.type === 'payment';

                  const typeClass = isWork
                    ? 'type-wage'
                    : isPayment
                      ? 'type-payment'
                      : 'type-advance';
                  const amountClass = isWork
                    ? 'amount-earned'
                    : isPayment
                      ? 'amount-received'
                      : 'amount-advance';
                  const typeLabel = isWork
                    ? t('history_type_work')
                    : isPayment
                      ? t('history_type_payment')
                      : t('history_type_advance');

                  const TypeIcon = isWork
                    ? WorkIcon
                    : isPayment
                      ? PaymentIcon
                      : AdvanceIcon;

                  const isConfirmingDelete = confirmDeleteId === item.id;

                  return (
                    <article
                      key={item.id}
                      className={`history-row-card${voiceSelectedEntryId === item.id ? ' history-row-card--voice-selected' : ''}`}
                      data-testid={`history-row-${item.id}`}
                    >
                      <div className="history-row-top">
                        <span className={`confirmation-type-badge ${typeClass}`}>
                          <TypeIcon size={18} />
                          <span>{typeLabel}</span>
                        </span>
                        <span className={`history-row-amount history-amount-large ${amountClass}`}>
                          ₹{formatRupee(item.amount)}
                        </span>
                      </div>

                      <div className="history-row-meta">
                        {item.site && (
                          <span className="history-meta-chip">{item.site}</span>
                        )}
                        {item.hours !== undefined && item.hours !== null && (
                          <span className="history-meta-chip">
                            {item.hours} {t('confirm_field_hours')}
                          </span>
                        )}
                        {item.days !== undefined && item.rate !== undefined && (
                          <span className="history-meta-chip">
                            {t('history_agreed_details', { days: item.days, rate: formatRupee(item.rate) })}
                          </span>
                        )}
                        {item.note && (
                          <p className="history-row-note">{item.note}</p>
                        )}
                      </div>

                      {isConfirmingDelete ? (
                        <div
                          className="history-delete-confirm"
                          role="alertdialog"
                          aria-modal="true"
                          aria-labelledby={`history-delete-title-${item.id}`}
                          aria-describedby={`history-delete-details-${item.id}`}
                          data-testid={`history-delete-confirm-${item.id}`}
                        >
                          <dl className="history-delete-details" id={`history-delete-details-${item.id}`}>
                            <div><dt>{t('confirm_field_type')}</dt><dd>{typeLabel}</dd></div>
                            <div><dt>{t('confirm_field_amount')}</dt><dd>₹{formatRupee(item.amount)}</dd></div>
                            <div><dt>{t('confirm_field_date')}</dt><dd>{formatReadableDate(item.date, undefined, getLocale())}</dd></div>
                            <div><dt>{t('confirm_field_site')}</dt><dd>{item.site || t('confirm_site_missing')}</dd></div>
                          </dl>
                          <p className="history-delete-question" id={`history-delete-title-${item.id}`}>
                            {getDeleteConfirmText(item)}
                          </p>
                          <div className="history-delete-actions">
                            <button
                              type="button"
                              className="action-btn btn-delete-confirm"
                              onClick={() => {
                                onDeleteEntry(item.id);
                                setDeleteOutcomeText(t('history_manual_delete_done'));
                                setConfirmDeleteId(null);
                              }}
                            >
                              <DeleteIcon size={22} />
                              {t('history_delete_confirm_yes')}
                            </button>
                            <button
                              type="button"
                              className="action-btn btn-keep-entry"
                              ref={keepDeleteButtonRef}
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              <CheckIcon size={22} />
                              {t('history_delete_confirm_no')}
                            </button>
                          </div>
                          <button
                            type="button"
                            className="action-btn btn-ghost history-delete-voice-btn"
                            onClick={startDeleteVoiceConfirmation}
                            aria-pressed={isDeleteListening}
                          >
                            <MicSvgIcon size={20} />
                            <span>{isDeleteListening ? t('mic_listening') : t('history_delete_voice_btn')}</span>
                          </button>
                          {deleteVoiceMessage && (
                            <p className="history-delete-voice-message" role="status">
                              {deleteVoiceMessage}
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="history-row-actions">
                          <button
                            type="button"
                            className="action-btn btn-edit-outline"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              setEditingEntry(item);
                            }}
                          >
                            <EditIcon size={20} />
                            {t('history_btn_edit')}
                          </button>
                          <button
                            type="button"
                            className="action-btn btn-delete-outline"
                            onClick={() => {
                              setEditingEntry(null);
                              setDeleteVoiceMessage('');
                              setDeleteOutcomeText('');
                              setConfirmDeleteId(item.id);
                            }}
                          >
                            <DeleteIcon size={20} />
                            {t('history_btn_delete')}
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
