import React from 'react';
import { getLocale, t } from '../i18n';
import { formatReadableDate } from '../lib/localDate';

const formatRupee = (num) => {
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0,
  }).format(num || 0);
};

export const RecentActivity = ({ records = [] }) => {
  const recentRecords = [...records].sort((a, b) => {
    const byCreatedAt = String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    return byCreatedAt || String(b.date || '').localeCompare(String(a.date || ''));
  });

  return (
    <section className="activity-section" aria-label={t('activity_title')}>
      <div className="section-heading-row">
        <h2 className="section-title">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10"></circle>
            <polyline points="12 6 12 12 16 14"></polyline>
          </svg>
          {t('activity_title')}
        </h2>
      </div>

      {recentRecords.length === 0 ? (
        <div className="empty-state">
          <svg className="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
            <polyline points="14 2 14 8 20 8"></polyline>
            <line x1="16" y1="13" x2="8" y2="13"></line>
            <line x1="16" y1="17" x2="8" y2="17"></line>
            <polyline points="10 9 9 9 8 9"></polyline>
          </svg>
          <p className="empty-title">{t('empty_state_title')}</p>
          <p className="empty-desc">{t('empty_state_desc')}</p>
          <p className="empty-example" data-testid="empty-state-example">{t('empty_state_example')}</p>
        </div>
      ) : (
        <div className="activity-list">
          {recentRecords.map((item) => {
            const isWork = item.type === 'work' || item.type === 'wage';
            const isAdvance = item.type === 'advance';
            const isPayment = item.type === 'payment';

            let typeClass = 'type-wage';
            let amountClass = 'amount-earned';
            let prefix = '+';
            let typeLabel = t('type_work');

            if (isPayment) {
              typeClass = 'type-payment';
              amountClass = 'amount-received';
              prefix = '✓';
              typeLabel = t('type_payment');
            } else if (isAdvance) {
              typeClass = 'type-advance';
              amountClass = 'amount-advance';
              prefix = '-';
              typeLabel = t('type_advance');
            }

            const detailsParts = [];
            if (item.site) detailsParts.push(item.site);
            if (item.hours !== undefined && item.hours !== null) {
              detailsParts.push(`${item.hours} ${t('confirm_field_hours')}`);
            }
            if (item.note) detailsParts.push(item.note);

            return (
              <div key={item.id} className="activity-item">
                <div className="activity-left">
                  <div className={`activity-badge-icon ${typeClass}`}>
                    {isWork && (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"></path>
                      </svg>
                    )}
                    {isPayment && (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12"></polyline>
                      </svg>
                    )}
                    {isAdvance && (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                      </svg>
                    )}
                  </div>
                  <div className="activity-info">
                    <span className="activity-type-label">{typeLabel}</span>
                    {detailsParts.length > 0 && (
                      <span className="activity-subdetails">{detailsParts.join(' • ')}</span>
                    )}
                  </div>
                </div>

                <div className="activity-right">
                  <span className={`activity-amount ${amountClass}`}>
                    {prefix}₹{formatRupee(item.amount)}
                  </span>
                  <span className="activity-date">{formatReadableDate(item.date, undefined, getLocale())}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
