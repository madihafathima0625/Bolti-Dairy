import React from 'react';
import { getLocale, t } from '../i18n';

export const Header = ({
  locale = getLocale(),
  onLocaleChange,
  isHelpOpen = false,
  helpControlsId,
  onHelpToggle,
}) => {
  const activeLocale = locale === 'en' ? 'en' : 'hi';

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
        <div className="header-actions no-print">
          <div
            className="language-selector"
            role="group"
            aria-label={t('lang_selector_label')}
            data-testid="language-selector"
          >
            <button
              type="button"
              className={`language-option ${activeLocale === 'hi' ? 'is-active' : ''}`}
              aria-pressed={activeLocale === 'hi'}
              data-testid="lang-option-hi"
              onClick={() => onLocaleChange?.('hi')}
            >
              <span lang="hi">{t('lang_hi_label')}</span>
            </button>
            <button
              type="button"
              className={`language-option ${activeLocale === 'en' ? 'is-active' : ''}`}
              aria-pressed={activeLocale === 'en'}
              data-testid="lang-option-en"
              onClick={() => onLocaleChange?.('en')}
            >
              <span lang="en">{t('lang_en_label')}</span>
            </button>
          </div>
          <button
            type="button"
            className={`header-help-btn ${isHelpOpen ? 'is-active' : ''}`}
            aria-label={t('help_toggle')}
            aria-expanded={isHelpOpen}
            aria-controls={helpControlsId}
            data-testid="header-help-btn"
            onClick={onHelpToggle}
          >
            <span aria-hidden="true">{t('help_toggle')}</span>
          </button>
        </div>
      </div>
    </header>
  );
};
