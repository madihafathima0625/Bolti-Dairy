import React, { useState, useMemo } from 'react';
import {
  totalEarned,
  totalPayments,
  totalAdvances,
  totalReceived,
  pendingStatus,
  sortedByDateDesc,
} from '../lib/ledger';
import { t } from '../i18n';

const formatRupee = (num) => {
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0,
  }).format(num || 0);
};

function getTodayDisplay() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const StatementScreen = ({ entries = [] }) => {
  const [selectedSite, setSelectedSite] = useState('');

  const sites = useMemo(() => {
    const map = new Map();
    for (const item of entries) {
      const raw = (item.site || '').trim();
      if (!raw) continue;
      const key = raw.toLowerCase();
      if (!map.has(key)) {
        map.set(key, raw);
      }
    }
    return Array.from(map.values());
  }, [entries]);

  const filter = selectedSite ? { site: selectedSite } : undefined;

  const earned = totalEarned(entries, filter);
  const payments = totalPayments(entries, filter);
  const advances = totalAdvances(entries, filter);
  const received = totalReceived(entries, filter);
  const status = pendingStatus(entries, filter);

  const filteredRows = useMemo(() => {
    const sorted = sortedByDateDesc(entries);
    if (!selectedSite) return sorted;
    const target = selectedSite.trim().toLowerCase();
    return sorted.filter(
      (item) => (item.site || '').trim().toLowerCase() === target
    );
  }, [entries, selectedSite]);

  const pendingWordKey =
    status.state === 'settled'
      ? 'statement_pending_settled'
      : status.state === 'advance_outstanding'
        ? 'statement_pending_advance'
        : 'statement_pending_owed';

  const typeLabel = (type) => {
    if (type === 'payment') return t('history_type_payment');
    if (type === 'advance') return t('history_type_advance');
    return t('history_type_work');
  };

  return (
    <div className="statement-screen" data-testid="statement-screen">
      <div className="statement-header-card">
        <div className="statement-header-top">
          <div>
            <h2 className="statement-title">{t('statement_title')}</h2>
            <p className="statement-date">
              {t('statement_generated_on', { date: getTodayDisplay() })}
            </p>
          </div>
          <button
            type="button"
            className="action-btn btn-primary no-print statement-print-btn"
            onClick={() => window.print()}
          >
            {t('statement_print_btn')}
          </button>
        </div>

        <div className="form-field no-print">
          <label htmlFor="statement-site-filter">
            {t('statement_site_filter_label')}
          </label>
          <select
            id="statement-site-filter"
            value={selectedSite}
            onChange={(e) => setSelectedSite(e.target.value)}
          >
            <option value="">{t('statement_site_all')}</option>
            {sites.map((site) => (
              <option key={site} value={site}>
                {site}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Totals Summary */}
      <section className="statement-totals-card" aria-label={t('statement_title')}>
        <div className="statement-total-row">
          <span>{t('statement_total_earned')}</span>
          <strong data-testid="stmt-earned">₹{formatRupee(earned)}</strong>
        </div>
        <div className="statement-total-row">
          <span>{t('statement_total_received')}</span>
          <strong data-testid="stmt-received">₹{formatRupee(received)}</strong>
        </div>
        <div className="statement-total-subrow">
          <span>{t('statement_payments_line')}</span>
          <span data-testid="stmt-payments">₹{formatRupee(payments)}</span>
        </div>
        <div className="statement-total-subrow">
          <span>{t('statement_advances_line')}</span>
          <span data-testid="stmt-advances">₹{formatRupee(advances)}</span>
        </div>
        <div className="statement-total-row statement-pending-row">
          <div>
            <span>{t('statement_pending_label')}</span>
            <small className="statement-pending-status" data-testid="stmt-pending-status">
              {t(pendingWordKey)}
            </small>
          </div>
          <strong data-testid="stmt-pending">₹{formatRupee(status.amount)}</strong>
        </div>
      </section>

      {/* Dated Table of Entries */}
      <section className="statement-table-wrapper">
        {filteredRows.length === 0 ? (
          <div className="empty-state">
            <p className="empty-title">{t('statement_empty')}</p>
          </div>
        ) : (
          <table className="statement-table">
            <thead>
              <tr>
                <th>{t('statement_table_date')}</th>
                <th>{t('statement_table_type')}</th>
                <th>{t('statement_table_site')}</th>
                <th className="num-col">{t('statement_table_amount')}</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((item) => {
                const detailParts = [item.site, item.note].filter(Boolean);
                if (item.hours !== undefined && item.hours !== null) {
                  detailParts.push(`${item.hours} ${t('confirm_field_hours')}`);
                }
                return (
                  <tr key={item.id}>
                    <td>{item.date}</td>
                    <td>{typeLabel(item.type)}</td>
                    <td>{detailParts.join(' • ') || '—'}</td>
                    <td className="num-col">₹{formatRupee(item.amount)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {/* Disclaimer */}
      <p className="statement-disclaimer" data-testid="statement-disclaimer">
        {t('statement_disclaimer')}
      </p>
    </div>
  );
};
