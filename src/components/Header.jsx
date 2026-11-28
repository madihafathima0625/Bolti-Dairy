import React from 'react';
import { t } from '../i18n';

export const Header = () => {
  return (
    <header className="app-header">
      <div className="header-top">
        <div className="brand-wrapper">
          <div className="brand-icon-box" aria-hidden="true">
            {/* Ledger Diary + Voice Wave Icon */}
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z" />
              <path d="M6 6h10" />
              <path d="M6 10h7" />
              <path d="M15 14v4" />
              <path d="M18 12v8" />
            </svg>
          </div>
          <div className="brand-titles">
            <h1 className="app-title">{t('app_name')}</h1>
            <span className="app-tagline">{t('app_tagline')}</span>
          </div>
        </div>
        <div className="language-badge" title={t('lang_badge')}>
          <span className="lang-dot"></span>
          <span>{t('lang_badge')}</span>
        </div>
      </div>
    </header>
  );
};
