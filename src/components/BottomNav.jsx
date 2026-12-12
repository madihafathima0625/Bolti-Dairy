import React from 'react';
import { t } from '../i18n';

export const BottomNav = ({ activeTab, onTabChange, micButton }) => {
  return (
    <nav className="bottom-nav" aria-label="मुख्य नेविगेशन">
      <div className="bottom-nav-links bottom-nav-links-left">
        <button
          type="button"
          className={`nav-tab-btn ${activeTab === 'home' ? 'active' : ''}`}
          onClick={() => onTabChange('home')}
          aria-label="होम स्क्रीन"
          aria-current={activeTab === 'home' ? 'page' : undefined}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
            <polyline points="9 22 9 12 15 12 15 22" />
          </svg>
          <span className="nav-tab-label">{t('nav_home')}</span>
        </button>

        <button
          type="button"
          className={`nav-tab-btn ${activeTab === 'history' ? 'active' : ''}`}
          onClick={() => onTabChange('history')}
          aria-label="काम का इतिहास"
          aria-current={activeTab === 'history' ? 'page' : undefined}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <polyline points="12 6 12 12 16 14" />
          </svg>
          <span className="nav-tab-label">{t('nav_history')}</span>
        </button>
      </div>

      {micButton}

      <div className="bottom-nav-links bottom-nav-links-right">
        <button
          type="button"
          className={`nav-tab-btn ${activeTab === 'statement' ? 'active' : ''}`}
          onClick={() => onTabChange('statement')}
          aria-label="खाता पर्ची और हिसाब"
          aria-current={activeTab === 'statement' ? 'page' : undefined}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="16" y1="13" x2="8" y2="13" />
            <line x1="16" y1="17" x2="8" y2="17" />
            <polyline points="10 9 9 9 8 9" />
          </svg>
          <span className="nav-tab-label">{t('nav_statement')}</span>
        </button>
      </div>
    </nav>
  );
};
