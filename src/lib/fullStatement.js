import {
  totalEarned,
  totalPayments,
  totalAdvances,
  totalReceived,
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

function splitSentences(text) {
  return text.match(/[^।!?]+[।!?]?/g)?.map((part) => part.trim()).filter(Boolean) || [];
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
  const totalReceivedAmount = totalReceived(list, filter);
  const balance = pendingStatus(list, filter);
  const workDays = daysWorked(list, filter);
  const lastPaymentDate = scopedEntries.find((entry) => entry.type === 'payment')?.date || null;
  const coveredRange = range || getDataRange(scopedEntries);
  const hasRecords = scopedEntries.length > 0;
  const rangeText = coveredRange
    ? `${formatDate(coveredRange.start)} से ${formatDate(coveredRange.end)}`
    : null;

  let header;
  if (cleanSite) {
    header = rangeText
      ? t('full_statement_header_site', { site: cleanSite, range: rangeText })
      : t('full_statement_header_site_all_time', { site: cleanSite });
  } else {
    header = rangeText
      ? t('full_statement_header_all', { range: rangeText })
      : t('full_statement_header_all_time');
  }

  const spokenParts = [header];
  if (!hasRecords) {
    const emptyKey = cleanSite
      ? range ? 'full_statement_empty_site_period' : 'full_statement_empty_site'
      : range ? 'full_statement_empty_period' : 'full_statement_empty_all';
    spokenParts.push(t(emptyKey, { site: cleanSite }));
    spokenParts.push(t('full_statement_disclaimer'));
    spokenParts.push(t('full_statement_offer'));
  } else {
    spokenParts.push(t('full_statement_earned', { amount: totalEarnedAmount }));
    spokenParts.push(t('full_statement_received', { amount: totalReceivedAmount }));
    if (totalAdvancesAmount > 0) {
      spokenParts.push(t('full_statement_advances', { amount: totalAdvancesAmount }));
    }
    const agreedEntries = scopedEntries.filter((entry) =>
      entry.type === 'work' &&
      Number.isSafeInteger(entry.days) &&
      Number.isSafeInteger(entry.rate)
    );
    if (agreedEntries.length > 0) {
      const rates = Array.from(new Set(agreedEntries.map((entry) => entry.rate))).sort((a, b) => a - b);
      spokenParts.push(t('full_statement_agreed_details', {
        rates: rates.join(' और '),
      }));
    }
    spokenParts.push(...splitSentences(getBalanceText(balance)));
    spokenParts.push(t('full_statement_days', { days: workDays }));
    if (lastPaymentDate) {
      spokenParts.push(t('full_statement_last_payment', { date: formatDate(lastPaymentDate) }));
    }
    spokenParts.push(t('full_statement_disclaimer'));
    spokenParts.push(t('full_statement_offer'));
  }

  const spokenText = spokenParts.join(' ');

  return {
    site: cleanSite || null,
    dateRange: range,
    coveredRange,
    workDays,
    totalEarned: totalEarnedAmount,
    totalPayments: totalPaymentsAmount,
    totalAdvances: totalAdvancesAmount,
    totalReceived: totalReceivedAmount,
    balance,
    lastPaymentDate,
    entries: scopedEntries,
    hasRecords,
    spokenParts,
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
