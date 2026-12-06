import { sortedByDateDesc } from './ledger';
import { sitesMatch } from './siteMatch';

export function getHistoryTodayStr(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function filterHistoryEntries(entries = [], filters = {}, todayStr = getHistoryTodayStr()) {
  const {
    type = 'all',
    site = '',
    period = 'all',
    dateRange = null,
  } = filters || {};

  return sortedByDateDesc(entries).filter((entry) => {
    if (type !== 'all' && entry.type !== type) return false;
    if (site && !sitesMatch(entry.site, site)) return false;
    if (dateRange) {
      return entry.date >= dateRange.start && entry.date <= dateRange.end;
    }
    if (period === 'today') return entry.date === todayStr;
    if (period === 'week') {
      const diff = (new Date(`${todayStr}T00:00:00Z`) - new Date(`${entry.date}T00:00:00Z`)) / 86400000;
      return diff >= 0 && diff < 7;
    }
    if (period === 'month') return entry.date.slice(0, 7) === todayStr.slice(0, 7);
    if (period === 'last-month') {
      const current = new Date(`${todayStr}T00:00:00Z`);
      current.setUTCMonth(current.getUTCMonth() - 1);
      return entry.date.slice(0, 7) === current.toISOString().slice(0, 7);
    }
    return true;
  });
}
