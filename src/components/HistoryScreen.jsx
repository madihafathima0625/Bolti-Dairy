import React, { useState, useRef, useEffect } from 'react';
import { sortedByDateDesc } from '../lib/ledger';
import { exportJson, importJson } from '../lib/storage';
import { parseConfirmation } from '../lib/parser';
import * as speechInput from '../lib/speechInput';
import * as speechOutput from '../lib/speechOutput';
import { EditEntryForm } from './EditEntryForm';
import { t } from '../i18n';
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

const DELETE_CONFIRM_TIMEOUT_MS = 15000;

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
}) => {
  const [editingEntry, setEditingEntry] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [pendingImport, setPendingImport] = useState(null); // Array<entry> | null
  const [importError, setImportError] = useState('');
  const [importSuccess, setImportSuccess] = useState('');
  const [backupSpeechFallback, setBackupSpeechFallback] = useState('');
  const [deleteVoiceMessage, setDeleteVoiceMessage] = useState('');
  const [isDeleteListening, setIsDeleteListening] = useState(false);
  const fileInputRef = useRef(null);
  const keepDeleteButtonRef = useRef(null);
  const deleteTimeoutRef = useRef(null);

  const groups = groupEntriesByDate(entries);

  const resetDeleteTimer = () => {
    if (deleteTimeoutRef.current !== null) {
      clearTimeout(deleteTimeoutRef.current);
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
    speechOutput.speak(t('history_delete_confirm_q'), { lang: 'hi-IN' });
    resetDeleteTimer();

    return () => {
      if (deleteTimeoutRef.current !== null) {
        clearTimeout(deleteTimeoutRef.current);
        deleteTimeoutRef.current = null;
      }
      speechInput.abort();
    };
  }, [confirmDeleteId]);

  const speakBackupExplanation = async (text) => {
    setBackupSpeechFallback('');
    const result = await speechOutput.speak(text, { lang: 'hi-IN' });
    if (!result.spoken) setBackupSpeechFallback(text);
  };

  const startDeleteVoiceConfirmation = () => {
    if (!confirmDeleteId) return;
    setDeleteVoiceMessage('');
    resetDeleteTimer();
    const started = speechInput.start({
      lang: 'hi-IN',
      onFinal: (transcript) => {
        setIsDeleteListening(false);
        if (parseConfirmation(transcript) === 'yes') {
          onDeleteEntry(confirmDeleteId);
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
    const todayStr = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `bolti-diary-backup-${todayStr}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleFileChange = async (e) => {
    setImportError('');
    setImportSuccess('');
    setPendingImport(null);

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
    onImportEntries(pendingImport);
    setImportSuccess(
      t('history_import_success', { count: pendingImport.length })
    );
    setPendingImport(null);
  };

  return (
    <div className="history-screen" data-testid="history-screen">
      <div className="section-heading-row">
        <h2 className="section-title">{t('history_title')}</h2>
      </div>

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

      {importError && (
        <div className="error-banner" role="alert" data-testid="import-error">
          <p>{importError}</p>
        </div>
      )}

      {importSuccess && (
        <div className="answer-card" role="status" data-testid="import-success">
          <p className="answer-text">{importSuccess}</p>
        </div>
      )}

      {pendingImport && (
        <div
          className="clarification-card"
          role="dialog"
          aria-label={t('history_backup_restore')}
          data-testid="import-confirm-dialog"
        >
          <p className="clarification-question">
            {t('history_import_confirm_q', { count: pendingImport.length })}
          </p>
          <div className="confirmation-actions">
            <button
              type="button"
              className="action-btn btn-primary"
              onClick={handleConfirmImport}
            >
              {t('history_import_confirm_yes')}
            </button>
            <button
              type="button"
              className="action-btn btn-ghost"
              onClick={() => setPendingImport(null)}
            >
              {t('history_import_confirm_no')}
            </button>
          </div>
        </div>
      )}

      {editingEntry && (
        <EditEntryForm
          initialDraft={editingEntry}
          onSave={(edited) => {
            onUpdateEntry(editingEntry.id, edited);
            setEditingEntry(null);
          }}
          onCancel={() => setEditingEntry(null)}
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
              <h3 className="history-date-heading">{group.date}</h3>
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
                      className="history-row-card"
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
                        {item.note && (
                          <p className="history-row-note">{item.note}</p>
                        )}
                      </div>

                      {isConfirmingDelete ? (
                        <div
                          className="history-delete-confirm"
                          role="region"
                          aria-label={t('history_delete_confirm_q')}
                          data-testid={`history-delete-confirm-${item.id}`}
                        >
                          <dl className="history-delete-details">
                            <div><dt>{t('confirm_field_type')}</dt><dd>{typeLabel}</dd></div>
                            <div><dt>{t('confirm_field_amount')}</dt><dd>₹{formatRupee(item.amount)}</dd></div>
                            <div><dt>{t('confirm_field_date')}</dt><dd>{item.date}</dd></div>
                            <div><dt>{t('confirm_field_site')}</dt><dd>{item.site || t('confirm_site_missing')}</dd></div>
                          </dl>
                          <p className="history-delete-question">
                            {t('history_delete_confirm_q')}
                          </p>
                          <div className="history-delete-actions">
                            <button
                              type="button"
                              className="action-btn btn-delete-confirm"
                              onClick={() => {
                                onDeleteEntry(item.id);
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
