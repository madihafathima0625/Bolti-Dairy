import {
  totalEarned,
  totalPayments,
  totalAdvances,
  daysWorked,
  pendingStatus,
  sortedByDateDesc,
} from './ledger';
import { sitesMatch } from './siteMatch';
import { t } from '../i18n';

function isCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function normalizeDateRange(dateRange) {
  if (
    !dateRange ||
    !isCalendarDate(dateRange.start) ||
    !isCalendarDate(dateRange.end) ||
    dateRange.start > dateRange.end
  ) {
    return null;
  }
  return { start: dateRange.start, end: dateRange.end };
}

function formatDate(dateString) {
  if (!isCalendarDate(dateString)) return dateString || '';
  return new Intl.DateTimeFormat('hi-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${dateString}T00:00:00Z`));
}

function getBalanceText(balance) {
  if (balance.state === 'owed_to_worker') {
    return t('balance_owed_to_worker', { amount: balance.amount });
  }
  if (balance.state === 'advance_outstanding') {
    return t('balance_advance_outstanding', { amount: balance.amount });
  }
  return t('balance_settled');
}

function getDataRange(entries) {
  if (entries.length === 0) return null;
  const dates = entries.map((entry) => entry.date).filter(isCalendarDate).sort();
  if (dates.length === 0) return null;
  return { start: dates[0], end: dates[dates.length - 1] };
}

export function buildFullStatementSummary(entries = [], { site = '', dateRange = null } = {}) {
  const list = Array.isArray(entries) ? entries : [];
  const cleanSite = typeof site === 'string' ? site.trim() : '';
  const range = normalizeDateRange(dateRange);
  const filter = {
    ...(cleanSite ? { site: cleanSite } : {}),
    ...(range ? { dateRange: range } : {}),
  };
  const scopedEntries = sortedByDateDesc(list).filter((entry) => (
    (!cleanSite || sitesMatch(entry?.site, cleanSite)) &&
    (!range || (entry.date >= range.start && entry.date <= range.end))
  ));
  const totalEarnedAmount = totalEarned(list, filter);
  const totalPaymentsAmount = totalPayments(list, filter);
  const totalAdvancesAmount = totalAdvances(list, filter);
  const balance = pendingStatus(list, filter);
  const workDays = daysWorked(list, filter);
  const lastPaymentDate = scopedEntries.find((entry) => entry.type === 'payment')?.date || null;
  const coveredRange = range || getDataRange(scopedEntries);
  const hasRecords = scopedEntries.length > 0;

  let spokenText;
  if (!hasRecords) {
    const emptyKey = cleanSite
      ? range ? 'full_statement_empty_site_period' : 'full_statement_empty_site'
      : range ? 'full_statement_empty_period' : 'full_statement_empty_all';
    spokenText = `${t(emptyKey, { site: cleanSite })} ${t('full_statement_disclaimer')}`;
  } else {
    const rangeText = coveredRange
      ? `${formatDate(coveredRange.start)} से ${formatDate(coveredRange.end)}`
      : t('full_statement_range_unknown');
    spokenText = t('full_statement_summary', {
      days: workDays,
      earned: totalEarnedAmount,
      payments: totalPaymentsAmount,
      advances: totalAdvancesAmount,
      balance: getBalanceText(balance),
      lastPayment: lastPaymentDate
        ? formatDate(lastPaymentDate)
        : t('full_statement_no_payment'),
      range: rangeText,
      disclaimer: t('full_statement_disclaimer'),
    });
  }

  return {
    site: cleanSite || null,
    dateRange: range,
    coveredRange,
    workDays,
    totalEarned: totalEarnedAmount,
    totalPayments: totalPaymentsAmount,
    totalAdvances: totalAdvancesAmount,
    balance,
    lastPaymentDate,
    entries: scopedEntries,
    hasRecords,
    spokenText,
  };
}

export function buildFullStatementDetails(summary) {
  const entries = Array.isArray(summary?.entries) ? summary.entries : [];
  if (entries.length === 0) return t('full_statement_detail_empty');

  const recentEntries = entries.slice(0, 5);
  const lines = recentEntries.map((entry) => {
    const typeKey = entry.type === 'payment'
      ? 'history_type_payment'
      : entry.type === 'advance'
        ? 'history_type_advance'
        : 'history_type_work';
    return t('full_statement_detail_entry', {
      date: formatDate(entry.date),
      type: t(typeKey),
      amount: entry.amount,
    });
  });
  const olderCount = entries.length - recentEntries.length;
  return [
    ...lines,
    t('full_statement_older_entries', { count: olderCount }),
    t('full_statement_on_screen'),
  ].join(' ');
}
