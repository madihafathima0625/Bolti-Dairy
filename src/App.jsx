import React, { useState, useRef, useEffect, useCallback } from 'react';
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
  SpeakerIcon,
  MicSvgIcon,
  CheckIcon,
} from './components/Icons';
import { useVoiceFlow } from './hooks/useVoiceFlow';
import { useSpeakOnTransition } from './hooks/useSpeakOnTransition';
import { showAndSpeak } from './lib/showAndSpeak';
import * as speechOutput from './lib/speechOutput';
import {
  totalEarned,
  totalReceived,
  pendingStatus,
} from './lib/ledger';
import { prepareForUserAction } from './lib/userAction';
import { getLocalDateString } from './lib/localDate';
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

async function speakSequence(lines, sequenceRef, speakingRef) {
  const sequenceId = sequenceRef.current + 1;
  sequenceRef.current = sequenceId;
  speakingRef.current = true;

  for (const line of lines) {
    if (sequenceRef.current !== sequenceId) return;
    await showAndSpeak(line);
  }

  if (sequenceRef.current === sequenceId) speakingRef.current = false;
}

function cancelSequence(sequenceRef, speakingRef) {
  if (!speakingRef.current) return;
  sequenceRef.current += 1;
  speakingRef.current = false;
  speechOutput.cancel();
}

export const App = () => {
  const [activeTab, setActiveTab] = useState('home');
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const visitedHelpTabsRef = useRef(new Set(['home']));
  const previousHelpTabRef = useRef(activeTab);
  const [helpOpenTab, setHelpOpenTab] = useState('home');
  const visitedToursRef = useRef(new Set());
  const tourSpeakingRef = useRef(false);
  const tourSequenceRef = useRef(0);
  const tourTimerRef = useRef(null);
  const [historyType, setHistoryType] = useState('all');
  const [historySite, setHistorySite] = useState('');
  const [historyPeriod, setHistoryPeriod] = useState('all');
  const [historyDateRange, setHistoryDateRange] = useState(null);
  const historyFiltersRef = useRef(null);
  historyFiltersRef.current = {
    type: historyType,
    site: historySite,
    period: historyPeriod,
    dateRange: historyDateRange,
  };
  const [statementSite, setStatementSite] = useState('');
  const [statementPeriod, setStatementPeriod] = useState('all');
  const [statementDateRange, setStatementDateRange] = useState(null);
  const [voiceDeleteId, setVoiceDeleteId] = useState(null);
  const [voiceEditRequest, setVoiceEditRequest] = useState(null);
  const [voiceSelectedEntryId, setVoiceSelectedEntryId] = useState(null);
  const voiceRequestNonceRef = useRef(0);
  const voiceFlow = useVoiceFlow({
    getWelcomeLines: () => [
      t('onboarding_welcome_intro'),
      ...[
        ['onboarding_label_work', 'onboarding_example_work'],
        ['onboarding_label_payment', 'onboarding_example_payment'],
        ['onboarding_label_advance', 'onboarding_example_advance'],
        ['onboarding_label_balance', 'onboarding_example_balance'],
      ].map(([labelKey, exampleKey]) => `${t(labelKey)} ${t(exampleKey)}`),
    ],
    getRetryExample: () => t({
      home: 'onboarding_home_example_1',
      history: 'onboarding_history_example_1',
      statement: 'onboarding_statement_example_1',
    }[activeTabRef.current]),
    getHistoryFilters: () => historyFiltersRef.current,
    onNavigate: setActiveTab,
    onHistoryFilter: ({ type, site, period, dateRange }) => {
      if (type !== undefined) setHistoryType(type);
      if (site !== undefined) setHistorySite(site);
      if (period !== undefined) setHistoryPeriod(period);
      if (dateRange !== undefined) setHistoryDateRange(dateRange);
    },
    onStatementFilter: ({ site, period, dateRange }) => {
      if (site !== undefined) setStatementSite(site);
      if (period !== undefined) setStatementPeriod(period);
      if (dateRange !== undefined) setStatementDateRange(dateRange);
    },
    onVoiceDeleteRequest: (id) => {
      voiceRequestNonceRef.current += 1;
      setVoiceDeleteId({ id, nonce: voiceRequestNonceRef.current });
    },
    onVoiceDeleteEnd: () => setVoiceDeleteId(null),
    onVoiceEditRequest: (id, changes) => {
      voiceRequestNonceRef.current += 1;
      setVoiceEditRequest({ id, changes, nonce: voiceRequestNonceRef.current });
    },
    onVoiceEditEnd: () => setVoiceEditRequest(null),
    onHistorySelection: (id) => setVoiceSelectedEntryId(id),
  });
  const showVoiceDebug =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('debug') === '1';
  const [seenGuide, setSeenGuide] = useState(() => readSeenGuideFlag());
  const [showCover, setShowCover] = useState(true);
  const [privacyNoticeSeen, setPrivacyNoticeSeen] = useState(() => readPrivacyNoticeFlag());
  const [showPrivacyNotice, setShowPrivacyNotice] = useState(() => !readPrivacyNoticeFlag());
  const [dismissedNoticeIds, setDismissedNoticeIds] = useState(() => new Set());
  const [historyNotice, setHistoryNotice] = useState(null);

  useEffect(() => {
    if (previousHelpTabRef.current === activeTab) return;
    previousHelpTabRef.current = activeTab;
    if (visitedHelpTabsRef.current.has(activeTab)) {
      setHelpOpenTab(null);
    } else {
      visitedHelpTabsRef.current.add(activeTab);
      setHelpOpenTab(activeTab);
    }
  }, [activeTab]);

  const handleDismissGuide = () => {
    setSeenGuide(true);
    try {
      window.localStorage?.setItem(SEEN_GUIDE_KEY, '1');
    } catch {
      // Ignore storage failures
    }
  };

  const {
    entries,
    flowState,
    isSpeaking,
    speakingText,
    speechSupported,
    persistent,
    storageStatus,
    noHindiVoice,
    showTypedFallback,
    interimText,
    lastFinalTranscript,
    draft,
    warnings,
    clarification,
    answerText,
    fullStatementActive,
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
    updateEntryById,
    deleteEntryById,
    replaceEntries,
  } = voiceFlow;

  const handleUpdateEntry = (id, changes) => {
    updateEntryById(id, changes);
  };

  const handleDeleteEntry = (id) => {
    deleteEntryById(id);
  };

  const handleImportEntries = (importedList) => {
    return replaceEntries(importedList);
  };

  const handleTabChange = (nextTab) => {
    if (nextTab !== activeTab) {
      stopConversation();
    }
    setActiveTab(nextTab);
  };

  const handleHistoryNoticeChange = useCallback((notice) => {
    setHistoryNotice(notice);
  }, []);

  const handleUserActionCapture = (event) => {
    if (tourTimerRef.current !== null) {
      clearTimeout(tourTimerRef.current);
      tourTimerRef.current = null;
      visitedToursRef.current.add(activeTabRef.current);
    }
    cancelSequence(tourSequenceRef, tourSpeakingRef);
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
  const errorBannerVisible = activeTab === 'home'
    ? Boolean(errorText)
    : Boolean(!speechSupported || errorText);
  const errorBannerText = activeTab !== 'home' && !speechSupported
    ? t('error_unsupported_elsewhere')
    : errorText;
  const speakableErrorKeys = [
    'error_mic_denied',
    'error_no_mic',
    'error_network',
    'error_voice_offline',
    'error_unsupported',
    'error_unsupported_elsewhere',
    'error_unknown',
  ];
  const saveFailurePrefix = `${t('error_save_failed', { reason: '' })}`;
  const errorMessageKey = voiceFlow.errorCode === 'save_failed' &&
    errorText.startsWith(saveFailurePrefix)
    ? 'error_save_failed'
    : speakableErrorKeys.find((key) => t(key) === errorBannerText);
  const errorSpeechText = errorMessageKey === 'error_save_failed'
    ? t('error_save_failed_spoken')
    : errorMessageKey
      ? errorBannerText
      : '';
  const storageDataWarningKey = storageStatus?.corrupt
    ? storageStatus.corruptCopySaved
      ? 'notice_storage_corrupt'
      : 'notice_storage_corrupt_copy_failed'
    : storageStatus?.droppedInvalidCount > 0
      ? storageStatus.corruptCopySaved
        ? 'notice_storage_dropped'
        : 'notice_storage_dropped_copy_failed'
      : null;
  const storageDataWarningText = storageDataWarningKey
    ? t(storageDataWarningKey, { count: storageStatus.droppedInvalidCount })
    : '';
  const importantMessages = [];
  if (errorBannerVisible && errorSpeechText && errorMessageKey !== 'error_save_failed') {
    importantMessages.push({
      id: `error:${voiceFlow.errorCode || errorMessageKey}:${errorSpeechText}`,
      text: errorSpeechText,
    });
  }
  if (!persistent) {
    importantMessages.push({
      id: 'storage:not-persistent',
      text: t('notice_not_persistent'),
    });
  }
  if (storageDataWarningKey === 'notice_storage_corrupt') {
    importantMessages.push({
      id: 'storage:corrupt',
      text: storageDataWarningText,
    });
  } else if (storageDataWarningKey === 'notice_storage_dropped') {
    importantMessages.push({
      id: 'storage:dropped',
      text: storageDataWarningText,
    });
  }
  useSpeakOnTransition(showCover ? [] : importantMessages);
  const importantMessageSignature = JSON.stringify(importantMessages);
  const noticeCandidates = [];
  if (errorBannerVisible && errorBannerText) {
    noticeCandidates.push({
      id: `error:${voiceFlow.errorCode || errorBannerText}:${errorBannerText}`,
      text: errorBannerText,
      speechText: errorSpeechText,
      type: 'error',
      testId: 'error-banner',
    });
  }
  if (activeTab === 'history' && historyNotice?.type === 'error') {
    noticeCandidates.push(historyNotice);
  }
  if (storageDataWarningKey) {
    noticeCandidates.push({
      id: `storage:${storageDataWarningKey}:${storageDataWarningText}`,
      text: storageDataWarningText,
      speechText: storageDataWarningText,
      type: 'warning',
      role: 'alert',
      testId: 'storage-data-warning',
    });
  } else if (!persistent) {
    noticeCandidates.push({
      id: 'storage:not-persistent',
      text: t('notice_not_persistent'),
      speechText: t('notice_not_persistent'),
      type: 'warning',
      testId: 'storage-notice',
    });
  }
  if (activeTab === 'history' && historyNotice && historyNotice.type !== 'error') {
    noticeCandidates.push(historyNotice);
  }
  if (activeTab !== 'home' && answerText === t('history_voice_deleted')) {
    noticeCandidates.push({
      id: `outcome:voice-delete:${answerText}`,
      text: answerText,
      speechText: answerText,
      type: 'outcome',
      testId: 'voice-delete-answer',
    });
  }
  if (showPrivacyNotice) {
    noticeCandidates.push({
      id: 'privacy:mic-notice',
      text: t('privacy_mic_notice'),
      speechText: t('privacy_mic_notice'),
      type: 'privacy',
      testId: 'privacy-notice',
    });
  }
  if (noHindiVoice) {
    noticeCandidates.push({
      id: 'warning:no-hindi-voice',
      text: t('notice_no_hindi_voice'),
      speechText: t('notice_no_hindi_voice'),
      type: 'warning',
      testId: 'hindi-voice-notice',
    });
  }
  const activeNoticeIds = JSON.stringify(noticeCandidates.map(({ id }) => id));
  useEffect(() => {
    const activeIds = new Set(JSON.parse(activeNoticeIds));
    setDismissedNoticeIds((current) => {
      const next = new Set([...current].filter((id) => activeIds.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [activeNoticeIds]);
  const visibleNotice = noticeCandidates.find(({ id }) => !dismissedNoticeIds.has(id));

  const renderHelpPanel = () => {
    const isOpen = helpOpenTab === activeTab;
    return (
      <section className="tab-help-panel" aria-label={t('onboarding_examples_title')}>
        <button
          type="button"
          className="help-toggle-btn"
          aria-expanded={isOpen}
          aria-controls={isOpen ? `tab-help-content-${activeTab}` : undefined}
          onClick={() => setHelpOpenTab(isOpen ? null : activeTab)}
        >
          <span className="help-toggle-icon" aria-hidden="true">?</span>
          <span>{t('help_toggle')}</span>
        </button>
        {isOpen && (
          <div className="onboarding-card" id={`tab-help-content-${activeTab}`}>
            <div className="onboarding-card-heading">
              <h2>{t('onboarding_examples_title')}</h2>
              {speechOutput.hasVoice() && (
                <button
                  type="button"
                  className="speaker-icon-btn onboarding-replay-btn"
                  aria-label={t('onboarding_replay')}
                  onClick={() => void speakSequence(tourLines, tourSequenceRef, tourSpeakingRef)}
                >
                  <SpeakerIcon size={18} />
                </button>
              )}
            </div>
            {activeTab === 'home' && (
              <p className="onboarding-tab-tip">{t('onboarding_home_intro')}</p>
            )}
            {activeTab === 'home' && (
              <div className="voice-helper-card">
                <p className="voice-examples">
                  {t('mic_examples_intro')} {t('mic_example_1')} • {t('mic_example_2')} • {t('mic_example_3')}
                </p>
              </div>
            )}
            <div className="onboarding-example-list">
              {tourExamples.map(({ label, example }) => (
                <article className="onboarding-example-card" key={`${label}:${example}`}>
                  <strong>{label}</strong>
                  <p>{example}</p>
                </article>
              ))}
            </div>
          </div>
        )}
      </section>
    );
  };

  const exampleCard = (labelKey, exampleKey) => ({
    label: t(labelKey),
    example: t(exampleKey),
  });
  const tourExamples = {
    home: [
      exampleCard('onboarding_label_work', 'onboarding_example_work'),
      exampleCard('onboarding_label_payment', 'onboarding_example_payment'),
      exampleCard('onboarding_label_advance', 'onboarding_example_advance'),
      exampleCard('onboarding_label_balance', 'onboarding_example_balance'),
    ],
    history: [
      exampleCard('onboarding_label_history_latest', 'onboarding_example_history_latest'),
      exampleCard('onboarding_label_history_site', 'onboarding_example_history_site'),
    ],
    statement: [exampleCard('onboarding_label_statement', 'onboarding_example_statement')],
  }[activeTab];
  const tourLines = {
    home: [
      t('onboarding_home_intro'),
      ...tourExamples.map(({ label, example }) => `${label} ${example}`),
    ],
    history: tourExamples.map(({ label, example }) => `${label} ${example}`),
    statement: tourExamples.map(({ label, example }) => `${label} ${example}`),
  }[activeTab];
  const tourLineSignature = JSON.stringify(tourLines);

  useEffect(() => {
    if (showCover) return undefined;
    if (visitedToursRef.current.has(activeTab)) return undefined;
    if (
      importantMessages.length > 0 ||
      isSpeaking ||
      noHindiVoice ||
      !speechOutput.hasVoice()
    ) {
      visitedToursRef.current.add(activeTab);
      return undefined;
    }

    const timerId = setTimeout(() => {
      if (tourTimerRef.current !== timerId) return;
      tourTimerRef.current = null;
      if (visitedToursRef.current.has(activeTab)) return;
      visitedToursRef.current.add(activeTab);
      void speakSequence(tourLines, tourSequenceRef, tourSpeakingRef);
    }, 0);
    tourTimerRef.current = timerId;

    return () => {
      if (tourTimerRef.current === timerId) {
        clearTimeout(timerId);
        tourTimerRef.current = null;
      }
      cancelSequence(tourSequenceRef, tourSpeakingRef);
    };
  }, [activeTab, importantMessageSignature, importantMessages.length, isSpeaking, noHindiVoice, showCover, tourLineSignature]);

  const summary = {
    totalEarned: earned,
    amountReceived: received,
    pendingAmount: pendingInfo.rawAmount,
  };

  const startAppFromCover = () => {
    dismissPrivacyNotice();
    setShowCover(false);
  };

  if (showCover) {
    return (
      <div className="cover-page" lang="hi" data-testid="cover-page">
        <div className="cover-brand">
          <div className="cover-logo" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z" />
              <path d="M6 6h10" />
              <path d="M6 10h7" />
              <path d="M15 14v4" />
              <path d="M18 12v8" />
            </svg>
          </div>
          <h1>{t('app_name')}</h1>
          <p>{t('app_tagline')}</p>
        </div>

        <ol className="cover-steps">
          <li>
            <MicSvgIcon size={30} />
            <span>{t('cover_step_speak')}</span>
          </li>
          <li>
            <SpeakerIcon size={30} />
            <span>{t('cover_step_listen')}</span>
          </li>
          <li>
            <CheckIcon size={30} />
            <span>{t('cover_step_confirm')}</span>
          </li>
        </ol>

        <div className="cover-privacy" data-testid="cover-privacy-notice">
          <p>{t('privacy_mic_notice')}</p>
          <button
            type="button"
            className="speaker-icon-btn"
            aria-label={t('privacy_notice_speak')}
            onClick={() => showAndSpeak(t('privacy_mic_notice'))}
          >
            <SpeakerIcon size={18} />
          </button>
        </div>

        <button
          type="button"
          className="cover-start-btn"
          onClick={startAppFromCover}
        >
          {t('cover_start')}
        </button>
      </div>
    );
  }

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

      {visibleNotice && (
        <div
          className={`notice-slot-item notice-${visibleNotice.type} no-print`}
          role={visibleNotice.role || (visibleNotice.type === 'error' ? 'alert' : 'status')}
          data-testid={visibleNotice.testId}
        >
          <p>{visibleNotice.text}</p>
          <button
            type="button"
            className="speaker-icon-btn"
            aria-label={t(visibleNotice.type === 'privacy'
              ? 'privacy_notice_speak'
              : 'error_replay_speak')}
            onClick={() => showAndSpeak(visibleNotice.speechText || visibleNotice.text)}
          >
            <SpeakerIcon size={18} />
          </button>
          <button
            type="button"
            className="notice-dismiss-btn"
            onClick={() => {
              setDismissedNoticeIds((current) => new Set(current).add(visibleNotice.id));
              if (visibleNotice.type === 'privacy') dismissPrivacyNotice();
            }}
          >
            {t(visibleNotice.type === 'privacy'
              ? 'privacy_notice_dismiss'
              : 'notice_dismiss')}
          </button>
        </div>
      )}

      <main className={`main-content ${activeTab === 'home' ? 'home-main-content' : ''}`}>
        {activeTab === 'home' && (
          <FinancialSummary summary={summary} pendingInfo={pendingInfo} />
        )}
        {isSpeaking && speakingText && (
          <div className="interim-transcript-box" role="status" aria-live="polite" data-testid="speaking-text">
            {speakingText}
          </div>
        )}
        {flowState === 'listening' && interimText && (
          <div className="interim-transcript-box" role="status" aria-live="polite">
            {interimText}
          </div>
        )}
        {lastFinalTranscript && (
          <p className="heard-transcript" data-testid="heard-transcript">
            <span>{t('heard_text_label')}</span> {lastFinalTranscript}
          </p>
        )}

        {activeTab === 'home' && (
          <>
            {showTypedFallback && (
              <div className="typed-fallback-wrapper">
                <p className="typed-fallback-hint">{t('type_input_hint')}</p>
                <TypedUtteranceBar onSubmit={submitTypedText} />
              </div>
            )}

            {(flowState === 'answering' || flowState === 'saved' || fullStatementActive) && answerText && (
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
                today={getLocalDateString()}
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

            <RecentActivity records={entries} />
            {renderHelpPanel()}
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
                    setHistoryDateRange(null);
                    setActiveTab('history');
                  }}
                >
                  <WorkIcon size={22} />
                  <span>{t('quick_ask_today')}</span>
                </button>
              </div>
            </section>

            {entries.length === 0 && !seenGuide && (
              <PictureGuide onDismiss={handleDismissGuide} />
            )}
          </>
        )}

        {activeTab === 'history' && (
          <>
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
              selectedDateRange={historyDateRange}
              onSelectedDateRangeChange={setHistoryDateRange}
              voiceDeleteId={voiceDeleteId}
              voiceEditRequest={voiceEditRequest}
              onClearVoiceEditRequest={() => setVoiceEditRequest(null)}
              voiceSelectedEntryId={voiceSelectedEntryId}
              onNoticeChange={handleHistoryNoticeChange}
            />
            {renderHelpPanel()}
          </>
        )}

        {activeTab === 'statement' && (
          <>
            <StatementScreen
              entries={entries}
              selectedSite={statementSite}
              onSelectedSiteChange={setStatementSite}
              selectedPeriod={statementPeriod}
              onSelectedPeriodChange={setStatementPeriod}
              selectedDateRange={statementDateRange}
              onSelectedDateRangeChange={setStatementDateRange}
            />
            {renderHelpPanel()}
          </>
        )}

        <p className="local-only-footer" data-testid="local-only-notice">
          {t('notice_local_only_backup')}
        </p>
        {privacyNoticeSeen && (
          <div className="privacy-footer" data-testid="privacy-footer">
            <p>{t('privacy_mic_notice')}</p>
            <button
              type="button"
              className="speaker-icon-btn"
              aria-label={t('privacy_notice_speak')}
              onClick={() => showAndSpeak(t('privacy_mic_notice'))}
            >
              <SpeakerIcon size={18} />
            </button>
          </div>
        )}
      </main>

      <BottomNav
        activeTab={activeTab}
        onTabChange={handleTabChange}
        micButton={(
          <MicButton
            variant="nav"
            flowState={flowState}
            isSpeaking={isSpeaking}
            speakingText={speakingText}
            interimText={interimText}
            recognizedText={lastFinalTranscript}
            draft={draft}
            speechSupported={speechSupported}
            onMicClick={handlePartnerMicTap}
          />
        )}
      />
    </div>
  );
};

export default App;
