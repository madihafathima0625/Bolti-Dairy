import React, { useState, useRef } from 'react';
import { sortedByDateDesc } from '../lib/ledger';
import { exportJson, importJson } from '../lib/storage';
import { EditEntryForm } from './EditEntryForm';
import { t } from '../i18n';
import { WorkIcon, PaymentIcon, AdvanceIcon } from './Icons';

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
  const fileInputRef = useRef(null);

  const groups = groupEntriesByDate(entries);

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
        setImportError(t('history_import_error', { reason: result.error }));
      } else {
        setPendingImport(result.entries);
      }
    } catch (err) {
      setImportError(
        t('history_import_error', { reason: err?.message || 'Read error' })
      );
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

      {/* Backup & Restore Controls */}
      <div className="backup-bar">
        <button
          type="button"
          className="action-btn btn-secondary"
          onClick={handleDownloadBackup}
        >
          {t('history_backup_download')}
        </button>

        <button
          type="button"
          className="action-btn btn-ghost"
          onClick={() => fileInputRef.current?.click()}
        >
          {t('history_backup_restore')}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          data-testid="backup-file-input"
          aria-label={t('history_backup_restore')}
          onChange={handleFileChange}
        />
      </div>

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
                        >
                          <p className="history-delete-question">
                            {t('history_delete_confirm_q')}
                          </p>
                          <div className="confirmation-actions">
                            <button
                              type="button"
                              className="action-btn btn-primary"
                              onClick={() => {
                                onDeleteEntry(item.id);
                                setConfirmDeleteId(null);
                              }}
                            >
                              {t('history_delete_confirm_yes')}
                            </button>
                            <button
                              type="button"
                              className="action-btn btn-ghost"
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              {t('history_delete_confirm_no')}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="history-row-actions">
                          <button
                            type="button"
                            className="action-btn btn-secondary"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              setEditingEntry(item);
                            }}
                          >
                            {t('history_btn_edit')}
                          </button>
                          <button
                            type="button"
                            className="action-btn btn-ghost"
                            onClick={() => {
                              setEditingEntry(null);
                              setConfirmDeleteId(item.id);
                            }}
                          >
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
