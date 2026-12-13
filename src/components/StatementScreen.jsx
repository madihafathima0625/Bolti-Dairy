import React, { useState, useMemo } from 'react';
import {
  totalEarned,
  totalPayments,
  totalAdvances,
  totalReceived,
  pendingStatus,
  sortedByDateDesc,
} from '../lib/ledger';
import { siteKey, sitesMatch } from '../lib/siteMatch';
import { getLocale, getSpeechLang, t } from '../i18n';
import { formatReadableDate } from '../lib/localDate';
import { FinancialSummary } from './FinancialSummary';
import * as speechOutput from '../lib/speechOutput';
import { SpeakerIcon, ShareIcon } from './Icons';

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

export const StatementScreen = ({
  entries = [],
  selectedSite: controlledSite,
  onSelectedSiteChange,
  selectedPeriod: controlledPeriod,
  onSelectedPeriodChange,
  selectedDateRange: controlledDateRange = null,
  onSelectedDateRangeChange,
}) => {
  const [localSite, setLocalSite] = useState('');
  const [localPeriod, setLocalPeriod] = useState('all');
  const [sharePreviewText, setSharePreviewText] = useState('');
  const selectedSite = controlledSite ?? localSite;
  const selectedPeriod = controlledPeriod ?? localPeriod;
  const selectedDateRange = controlledDateRange;
  const setSelectedSite = onSelectedSiteChange || setLocalSite;
  const setSelectedPeriod = onSelectedPeriodChange || setLocalPeriod;

  const sites = useMemo(() => {
    const map = new Map();
    for (const item of sortedByDateDesc(entries)) {
      const raw = (item.site || '').trim();
      if (!raw) continue;
      const key = siteKey(raw);
      const bucket = key.length >= 2 ? key : raw.toLowerCase();
      if (!map.has(bucket)) {
        map.set(bucket, raw);
      }
    }
    return Array.from(map.values());
  }, [entries]);

  const periodFilteredRows = useMemo(() => {
    if (selectedDateRange) {
      return entries.filter((item) =>
        item.date >= selectedDateRange.start && item.date <= selectedDateRange.end
      );
    }
    if (selectedPeriod === 'all') return entries;
    const todayStr = getTodayDisplay();
    if (selectedPeriod === 'today') return entries.filter((item) => item.date === todayStr);
    if (selectedPeriod === 'month') return entries.filter((item) => item.date.slice(0, 7) === todayStr.slice(0, 7));
    if (selectedPeriod === 'week') {
      return entries.filter((item) => {
        const diff = (new Date(`${todayStr}T00:00:00Z`) - new Date(`${item.date}T00:00:00Z`)) / 86400000;
        return diff >= 0 && diff < 7;
      });
    }
    if (selectedPeriod === 'last-month') {
      const current = new Date(`${todayStr}T00:00:00Z`);
      current.setUTCMonth(current.getUTCMonth() - 1);
      const month = current.toISOString().slice(0, 7);
      return entries.filter((item) => item.date.slice(0, 7) === month);
    }
    return entries;
  }, [entries, selectedPeriod, selectedDateRange]);

  const periodAndSiteFilter = (item) =>
    (!selectedSite || sitesMatch(item.site, selectedSite));
  const displayedEntries = periodFilteredRows.filter(periodAndSiteFilter);
  const earned = totalEarned(displayedEntries);
  const payments = totalPayments(displayedEntries);
  const advances = totalAdvances(displayedEntries);
  const received = totalReceived(displayedEntries);
  const status = pendingStatus(displayedEntries);

  const filteredRows = useMemo(() => {
    return sortedByDateDesc(displayedEntries);
  }, [displayedEntries]);

  const typeLabel = (type) => {
    if (type === 'payment') return t('history_type_payment');
    if (type === 'advance') return t('history_type_advance');
    return t('history_type_work');
  };

  const periodLabel = selectedDateRange
    ? t('query_period_range', selectedDateRange)
    : {
    all: t('history_period_all'),
    today: t('history_period_today'),
    week: t('history_period_week'),
    month: t('history_period_month'),
    'last-month': t('history_period_last_month'),
  }[selectedPeriod];

  const speakStatement = async () => {
    const siteText = selectedSite || t('statement_site_all');
    const balanceText =
      status.state === 'settled'
        ? t('balance_settled')
        : status.state === 'advance_outstanding'
          ? t('balance_advance_outstanding', { amount: status.amount })
          : t('balance_owed_to_worker', { amount: status.amount });
    await speechOutput.speak(
      t('statement_speak_summary', {
        site: siteText,
        period: periodLabel,
        earned,
        received,
        balance: balanceText,
      }),
      { lang: getSpeechLang() }
    );
  };

  const buildShareText = () => {
    const siteText = selectedSite || t('statement_site_all');
    return (
      `${t('app_name')} — ${t('statement_title')}\n${siteText} · ${periodLabel}\n` +
      `${t('statement_total_earned')}: ₹${formatRupee(earned)}\n` +
      `${t('statement_total_received')}: ₹${formatRupee(received)}\n` +
      `${t('statement_pending_label')}: ₹${formatRupee(status.amount)}\n` +
      t('statement_disclaimer')
    );
  };

  const shareStatement = () => {
    setSharePreviewText(buildShareText());
  };

  const confirmShareStatement = () => {
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function'
    ) {
      navigator.share({
        title: t('statement_title'),
        text: sharePreviewText,
      }).catch(() => {});
      setSharePreviewText('');
    }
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

        <div className="statement-filter-grid no-print">
          <div className="form-field">
            <label htmlFor="statement-site-filter">
              {t('statement_site_filter_label')}
            </label>
            <select
              id="statement-site-filter"
              value={selectedSite}
              onChange={(e) => setSelectedSite(e.target.value)}
            >
              <option value="">{t('statement_site_all')}</option>
              {selectedSite && !sites.some((site) => siteKey(site) === siteKey(selectedSite)) && (
                <option value={selectedSite}>{selectedSite}</option>
              )}
              {sites.map((site) => (
                <option key={site} value={site}>
                  {site}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="statement-period-filter">{t('statement_period_filter')}</label>
            <select
              id="statement-period-filter"
              value={selectedDateRange ? 'custom' : selectedPeriod}
              onChange={(e) => {
                onSelectedDateRangeChange?.(null);
                setSelectedPeriod(e.target.value);
              }}
            >
              <option value="all">{t('history_period_all')}</option>
              <option value="today">{t('history_period_today')}</option>
              <option value="week">{t('history_period_week')}</option>
              <option value="month">{t('history_period_month')}</option>
              <option value="last-month">{t('history_period_last_month')}</option>
              {selectedDateRange && (
                <option value="custom">
                  {t('query_period_range', selectedDateRange)}
                </option>
              )}
            </select>
          </div>
        </div>
        <div className="statement-action-row no-print">
          <button
            type="button"
            className="action-btn btn-secondary"
            data-speech-action="true"
            onClick={speakStatement}
          >
            <SpeakerIcon size={22} />
            <span>{t('statement_speak_btn')}</span>
          </button>
          <button type="button" className="action-btn btn-ghost" onClick={shareStatement}>
            <ShareIcon size={22} />
            <span>{t('statement_share_btn')}</span>
          </button>
        </div>
        {sharePreviewText && (
          <section className="share-preview no-print" role="region" aria-label={t('statement_share_preview_title')}>
            <p className="share-preview-question">{t('statement_share_confirm_question')}</p>
            <pre className="share-preview-text">{sharePreviewText}</pre>
            {typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
              <div className="statement-action-row">
                <button type="button" className="action-btn btn-primary" onClick={confirmShareStatement}>
                  {t('statement_share_confirm_btn')}
                </button>
                <button type="button" className="action-btn btn-ghost" onClick={() => setSharePreviewText('')}>
                  {t('confirm_btn_cancel')}
                </button>
              </div>
            ) : (
              <p className="share-preview-guidance" role="status">
                {t('statement_share_pdf_guidance')}
              </p>
            )}
          </section>
        )}
      </div>

      {/* Totals Summary */}
      <section className="statement-totals-card" aria-label={t('statement_title')}>
        <FinancialSummary
          summary={{
            totalEarned: earned,
            amountReceived: received,
            pendingAmount: status.rawAmount,
          }}
          pendingInfo={status}
          testIdPrefix="stmt"
          labels={{
            earned: 'statement_total_earned',
            received: 'statement_total_received',
            pending: 'statement_pending_label',
          }}
        />
        <div className="statement-breakdown">
          <div className="statement-total-subrow">
            <span>{t('statement_payments_line')}</span>
            <span data-testid="stmt-payments">₹{formatRupee(payments)}</span>
          </div>
          <div className="statement-total-subrow">
            <span>{t('statement_advances_line')}</span>
            <span data-testid="stmt-advances">₹{formatRupee(advances)}</span>
          </div>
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
                if (item.days !== undefined && item.rate !== undefined) {
                  detailParts.push(t('history_agreed_details', {
                    days: item.days,
                    rate: formatRupee(item.rate),
                  }));
                }
                return (
                  <tr key={item.id}>
                    <td>{formatReadableDate(item.date, undefined, getLocale())}</td>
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
