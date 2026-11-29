import React, { useState, useEffect } from 'react';
import { Header } from './components/Header';
import { MicButton } from './components/MicButton';
import { FinancialSummary } from './components/FinancialSummary';
import { RecentActivity } from './components/RecentActivity';
import { BottomNav } from './components/BottomNav';
import { HistoryScreen } from './components/HistoryScreen';
import { StatementScreen } from './components/StatementScreen';
import { ConfirmationCard } from './components/ConfirmationCard';
import { EditEntryForm } from './components/EditEntryForm';
import { TypedUtteranceBar } from './components/TypedUtteranceBar';
import { PictureGuide } from './components/PictureGuide';
import {
  WorkIcon,
  PaymentIcon,
  AdvanceIcon,
  PendingIcon,
} from './components/Icons';
import { useVoiceFlow } from './hooks/useVoiceFlow';
import {
  totalEarned,
  totalReceived,
  pendingStatus,
  sortedByDateDesc,
  updateEntry,
  removeEntry,
} from './lib/ledger';
import { saveEntries } from './lib/storage';
import { prepareForUserAction } from './lib/userAction';
import { t } from './i18n';

const SEEN_GUIDE_KEY = 'bolti-diary:seenGuide';
const PRIVACY_NOTICE_KEY = 'bolti-diary:privacyNoticeSeen';

function readSeenGuideFlag() {
  try {
    return typeof window !== 'undefined' && Boolean(window.localStorage?.getItem(SEEN_GUIDE_KEY));
  } catch {
    return false;
  }
}

function readPrivacyNoticeFlag() {
  try {
    return typeof window !== 'undefined' && Boolean(window.localStorage?.getItem(PRIVACY_NOTICE_KEY));
  } catch {
    return false;
  }
}

export const App = () => {
  const [activeTab, setActiveTab] = useState('home');
  const [historyType, setHistoryType] = useState('all');
  const [historySite, setHistorySite] = useState('');
  const [historyPeriod, setHistoryPeriod] = useState('all');
  const [statementSite, setStatementSite] = useState('');
  const [statementPeriod, setStatementPeriod] = useState('all');
  const [voiceDeleteId, setVoiceDeleteId] = useState(null);
  const [voiceEditRequest, setVoiceEditRequest] = useState(null);
  const voiceFlow = useVoiceFlow({
    onNavigate: setActiveTab,
    onHistoryFilter: ({ type, site, period }) => {
      if (type !== undefined) setHistoryType(type);
      if (site !== undefined) setHistorySite(site);
      if (period !== undefined) setHistoryPeriod(period);
    },
    onStatementFilter: ({ site, period }) => {
      if (site !== undefined) setStatementSite(site);
      if (period !== undefined) setStatementPeriod(period);
    },
    onUpdateEntry: (id, changes) => {
      setEntries((current) => {
        const next = updateEntry(current, id, changes);
        saveEntries(next);
        return next;
      });
    },
    onDeleteEntry: (id) => {
      setEntries((current) => {
        const next = removeEntry(current, id);
        saveEntries(next);
        return next;
      });
    },
    onVoiceDeleteRequest: (id) => setVoiceDeleteId({ id, nonce: Date.now() }),
    onVoiceEditRequest: (id, changes) => setVoiceEditRequest({ id, changes, nonce: Date.now() }),
  });
  const showVoiceDebug =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('debug') === '1';
  const [entries, setEntries] = useState(() => voiceFlow.entries);
  const [seenGuide, setSeenGuide] = useState(() => readSeenGuideFlag());
  const [privacyNoticeSeen, setPrivacyNoticeSeen] = useState(() => readPrivacyNoticeFlag());
  const [showPrivacyNotice, setShowPrivacyNotice] = useState(() => !readPrivacyNoticeFlag());

  const handleDismissGuide = () => {
    setSeenGuide(true);
    try {
      window.localStorage?.setItem(SEEN_GUIDE_KEY, '1');
    } catch {
      // Ignore storage failures
    }
  };

  useEffect(() => {
    setEntries(voiceFlow.entries);
  }, [voiceFlow.entries]);

  const handleUpdateEntry = (id, changes) => {
    const next = updateEntry(entries, id, changes);
    saveEntries(next);
    setEntries(next);
  };

  const handleDeleteEntry = (id) => {
    const next = removeEntry(entries, id);
    saveEntries(next);
    setEntries(next);
  };

  const handleImportEntries = (importedList) => {
    saveEntries(importedList);
    setEntries(importedList);
  };

  const {
    flowState,
    isSpeaking,
    speakingText,
    persistent,
    noHindiVoice,
    showTypedFallback,
    interimText,
    draft,
    warnings,
    clarification,
    answerText,
    errorText,
    isEditing,
    handleMicTap,
    listenAgain,
    submitTypedText,
    confirmDraft,
    cancelDraft,
    stopConversation,
    openEdit,
    closeEdit,
    resolveClarification,
    resetToIdle,
  } = voiceFlow;

  const handleTabChange = (nextTab) => {
    if (nextTab !== activeTab) {
      stopConversation();
    }
    setActiveTab(nextTab);
  };

  const handleUserActionCapture = (event) => {
    const result = prepareForUserAction(
      event.target,
      voiceFlow.interruptForUserAction
    );
    if (result === 'suppressed') {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const handlePartnerMicTap = () => {
    if (!privacyNoticeSeen) {
      setShowPrivacyNotice(true);
      return;
    }
    handleMicTap();
  };

  const dismissPrivacyNotice = () => {
    try {
      window.localStorage?.setItem(PRIVACY_NOTICE_KEY, '1');
    } catch {
      // The notice may still be dismissed for this session.
    }
    setPrivacyNoticeSeen(true);
    setShowPrivacyNotice(false);
  };

  const earned = totalEarned(entries);
  const received = totalReceived(entries);
  const pendingInfo = pendingStatus(entries);
  const sortedEntries = sortedByDateDesc(entries);

  const summary = {
    totalEarned: earned,
    amountReceived: received,
    pendingAmount: pendingInfo.rawAmount,
  };

  return (
    <div className="app-container" lang="hi" onClickCapture={handleUserActionCapture}>
      <Header />

      {showVoiceDebug && (
        <details className="voice-debug-strip no-print" data-testid="voice-debug">
          <summary>{t('debug_voice_title')}</summary>
          <dl>
            <dt>{t('debug_last_interim')}</dt><dd>{voiceFlow.lastInterimTranscript || '—'}</dd>
            <dt>{t('debug_last_final')}</dt><dd>{voiceFlow.lastFinalTranscript || '—'}</dd>
            <dt>{t('debug_parsed_intent')}</dt><dd>{voiceFlow.lastParsedIntent || '—'}</dd>
            <dt>{t('debug_needs_clarification')}</dt><dd>{String(voiceFlow.lastNeedsClarification ?? '—')}</dd>
            <dt>{t('debug_flow_state')}</dt><dd>{voiceFlow.flowState}</dd>
            <dt>{t('debug_listen_context')}</dt><dd>{voiceFlow.listenContext}</dd>
            <dt>{t('debug_is_speaking')}</dt><dd>{String(voiceFlow.isSpeaking)}</dd>
            <dt>{t('debug_last_speech_error')}</dt><dd>{voiceFlow.lastSpeechErrorCode || '—'}</dd>
          </dl>
        </details>
      )}

      {!persistent && (
        <div className="notice-banner notice-amber no-print" role="status">
          <span>{t('notice_not_persistent')}</span>
        </div>
      )}

      {noHindiVoice && (
        <div className="notice-banner notice-amber no-print" role="status">
          <span>{t('notice_no_hindi_voice')}</span>
        </div>
      )}

      <main className="main-content">
        {activeTab === 'home' && (
          <>
            {showPrivacyNotice && (
              <aside className="privacy-notice" role="status" data-testid="privacy-notice">
                <p>{t('privacy_mic_notice')}</p>
                <button
                  type="button"
                  className="action-btn btn-primary"
                  onClick={dismissPrivacyNotice}
                >
                  {t('privacy_notice_dismiss')}
                </button>
              </aside>
            )}
            {privacyNoticeSeen && (
              <p className="privacy-footer" data-testid="privacy-footer">
                {t('privacy_mic_notice')}
              </p>
            )}
            {entries.length === 0 && !seenGuide && (
              <PictureGuide onDismiss={handleDismissGuide} />
            )}

            <MicButton
              flowState={flowState}
              isSpeaking={isSpeaking}
              speakingText={speakingText}
              interimText={interimText}
              draft={draft}
              onMicClick={handlePartnerMicTap}
            />

            <section className="quick-ask-section" aria-label={t('quick_ask_title')}>
              <h2 className="section-title">{t('quick_ask_title')}</h2>
              <button
                type="button"
                className="quick-ask-button quick-ask-primary"
                onClick={() => submitTypedText(t('quick_ask_pending'))}
              >
                <PendingIcon size={24} />
                <span>{t('quick_ask_pending')}</span>
              </button>
              <div className="quick-ask-secondary">
                <button
                  type="button"
                  className="quick-ask-button"
                  onClick={() => submitTypedText(t('quick_ask_earned'))}
                >
                  <WorkIcon size={22} />
                  <span>{t('quick_ask_earned')}</span>
                </button>
                <button
                  type="button"
                  className="quick-ask-button"
                  onClick={() => submitTypedText(t('quick_ask_received'))}
                >
                  <PaymentIcon size={22} />
                  <span>{t('quick_ask_received')}</span>
                </button>
              </div>
              <div className="quick-ask-secondary">
                <button
                  type="button"
                  className="quick-ask-button"
                  onClick={() => setActiveTab('history')}
                >
                  <PendingIcon size={22} />
                  <span>{t('quick_ask_last')}</span>
                </button>
                <button
                  type="button"
                  className="quick-ask-button"
                  onClick={() => {
                    setHistoryPeriod('today');
                    setActiveTab('history');
                  }}
                >
                  <WorkIcon size={22} />
                  <span>{t('quick_ask_today')}</span>
                </button>
              </div>
            </section>

            {errorText && (
              <div className="error-banner" role="alert" data-testid="error-banner">
                <p>{errorText}</p>
              </div>
            )}

            {showTypedFallback && (
              <div className="typed-fallback-wrapper">
                <p className="typed-fallback-hint">{t('type_input_hint')}</p>
                <TypedUtteranceBar onSubmit={submitTypedText} />
              </div>
            )}

            {(flowState === 'answering' || flowState === 'saved') && answerText && (
              <section
                className="answer-card"
                role="status"
                aria-live="polite"
                lang="hi"
                data-testid="answer-card"
              >
                <p className="answer-text">{answerText}</p>
                <button
                  type="button"
                  className="action-btn btn-ghost answer-dismiss-btn"
                  onClick={resetToIdle}
                >
                  {t('confirm_btn_cancel')}
                </button>
              </section>
            )}

            {clarification && !isEditing && (
              <section
                className="clarification-card"
                role="region"
                aria-live="polite"
                lang="hi"
                data-testid="clarification-card"
              >
                <p className="clarification-question">{clarification.message}</p>

                {clarification.options && clarification.options.length > 0 && (
                  <div className="clarification-options">
                    {clarification.options.map((opt) => {
                      const OptIcon =
                        opt.intentType === 'work'
                          ? WorkIcon
                          : opt.intentType === 'payment'
                            ? PaymentIcon
                            : opt.intentType === 'advance'
                              ? AdvanceIcon
                              : null;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          className="action-btn btn-secondary clarification-option-btn"
                          onClick={() => resolveClarification(opt)}
                        >
                          {OptIcon && <OptIcon size={24} />}
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="clarification-actions">
                  <button
                    type="button"
                    className="action-btn btn-primary"
                    onClick={listenAgain}
                  >
                    {t('clarify_listen_again')}
                  </button>
                  <button
                    type="button"
                    className="action-btn btn-ghost"
                    onClick={cancelDraft}
                  >
                    {t('confirm_btn_cancel')}
                  </button>
                </div>
              </section>
            )}

            {flowState === 'confirming' && !isEditing && draft && (
              <ConfirmationCard
                draft={draft}
                warnings={warnings}
                readbackText={speakingText}
                onConfirm={confirmDraft}
                onEdit={openEdit}
                onCancel={cancelDraft}
              />
            )}

            {isEditing && draft && (
              <EditEntryForm
                initialDraft={draft}
                onSave={(edited) => confirmDraft(edited)}
                onCancel={closeEdit}
              />
            )}

            <FinancialSummary summary={summary} pendingInfo={pendingInfo} />
            <RecentActivity records={sortedEntries} />
          </>
        )}

        {activeTab === 'history' && (
          <HistoryScreen
            entries={entries}
            onUpdateEntry={handleUpdateEntry}
            onDeleteEntry={handleDeleteEntry}
            onImportEntries={handleImportEntries}
            selectedType={historyType}
            onSelectedTypeChange={setHistoryType}
            selectedSite={historySite}
            onSelectedSiteChange={setHistorySite}
            selectedPeriod={historyPeriod}
            onSelectedPeriodChange={setHistoryPeriod}
            voiceDeleteId={voiceDeleteId}
            voiceEditRequest={voiceEditRequest}
          />
        )}

        {activeTab === 'statement' && (
          <StatementScreen
            entries={entries}
            selectedSite={statementSite}
            onSelectedSiteChange={setStatementSite}
            selectedPeriod={statementPeriod}
            onSelectedPeriodChange={setStatementPeriod}
          />
        )}
      </main>

      <BottomNav activeTab={activeTab} onTabChange={handleTabChange} />
    </div>
  );
};

export default App;
