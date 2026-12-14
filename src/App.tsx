import { DeckSync } from './components/DeckSync';
import { withQuestionDiagram } from './services/deckMerge';
import { EngineSwitch } from './components/EngineSwitch';
import { planRound } from './services/practice';
import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Clock,
  History,
  LogOut,
  Moon,
  Settings,
  Square,
  Sun,
  User,
  Cat,
} from 'lucide-react';
import type {
  AIProvider,
  ActiveTab,
  AppSettings,
  Deck,
  MistakeItem,
  Question,
  QuestionAttempt,
  RoundReport,
} from './types';
import {
  addMistake,
  addStudySessionSec,
  deleteReport,
  getMasteryByQuestion,
  getOfficialSampleDecks,
  loadDecks,
  loadMistakes,
  loadReports,
  loadSettings,
  loadTotalStudySec,
  removeMistake,
  saveDecks,
  saveReport,
  saveSettings,
  switchProviderProfile,
} from './services/storage';
import { getCurrentUsername, logoutAccount } from './services/auth';
import { buildRoundReport } from './services/synthesis';
import { speakText, stopSpeaking } from './services/speech';
import { WelcomeScreen } from './components/WelcomeScreen';
import { AuthScreen } from './components/AuthScreen';
import {
  StudySummaryModal,
  formatClockTimer,
  formatStudyDurationChinese,
} from './components/StudySummaryModal';
import { HomeView } from './components/HomeView';
import { TeachView } from './components/TeachView';
import { ReviewView } from './components/ReviewView';
import { HistoryView } from './components/HistoryView';
import { DeckEditorModal } from './components/DeckEditorModal';
import { SettingsModal } from './components/SettingsModal';
import { APP_VERSION } from './version';

export default function App() {
  const [currentUser, setCurrentUser] = useState<string | null>(() => getCurrentUsername());
  const [decks, setDecks] = useState<Deck[]>(() =>
    currentUser ? loadDecks(currentUser) : []
  );
  const [reports, setReports] = useState<RoundReport[]>(() =>
    currentUser ? loadReports(currentUser) : []
  );
  const [settings, setSettings] = useState<AppSettings>(() =>
    loadSettings(currentUser ?? undefined)
  );
  const [mistakes, setMistakes] = useState<MistakeItem[]>(() =>
    currentUser ? loadMistakes(currentUser) : []
  );

  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [activeDeck, setActiveDeck] = useState<Deck | null>(null);
  const [activeQuestions, setActiveQuestions] = useState<Question[]>([]);
  const [currentReport, setCurrentReport] = useState<RoundReport | null>(null);

  const [isNewDeckOpen, setIsNewDeckOpen] = useState(false);
  const [previewProvider, setPreviewProvider] = useState<AIProvider | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  // Welcome -> Auth -> Study workspace flow & study timer state
  const [screen, setScreen] = useState<'welcome' | 'auth' | 'app'>('welcome');
  const [isStudying, setIsStudying] = useState(false);
  const [sessionSec, setSessionSec] = useState(0);
  const [totalStudySec, setTotalStudySec] = useState<number>(() =>
    currentUser ? loadTotalStudySec(currentUser) : 0
  );
  const [isSummaryOpen, setIsSummaryOpen] = useState(false);
  const [lastEndedSessionSec, setLastEndedSessionSec] = useState(0);

  const accountId = currentUser ?? undefined;
  const masteryMap = useMemo(() => getMasteryByQuestion(reports), [reports]);
  const mistakeIds = useMemo(() => new Set(mistakes.map((m) => m.questionId)), [mistakes]);

  const hydrateAccountState = (username: string) => {
    setCurrentUser(username);
    setDecks(loadDecks(username));
    setReports(loadReports(username));
    setMistakes(loadMistakes(username));
    setSettings(loadSettings(username));
    setTotalStudySec(loadTotalStudySec(username));
    setActiveTab('home');
    setActiveDeck(null);
    setActiveQuestions([]);
    setCurrentReport(null);
  };

  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  useEffect(() => {
    if (!isStudying) return;
    const timer = window.setInterval(() => {
      setSessionSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isStudying]);

  const handleSaveSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next, accountId);
  };

  const handleToggleTheme = () => {
    const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
    handleSaveSettings({ ...settings, theme: nextTheme });
  };

  const handleQuickSwitchProvider = (target: AIProvider) => {
    const next = switchProviderProfile(settings, target);
    if (target !== 'local' && !next.configured.includes(target)) {
      setPreviewProvider(target);
      setIsSettingsOpen(true);
    } else handleSaveSettings(next);
  };

  const handleStartStudy = () => {
    if (!currentUser) {
      setScreen('auth');
      return;
    }
    hydrateAccountState(currentUser);
    setScreen('app');
    setSessionSec(0);
    setIsStudying(true);
    setIsSummaryOpen(false);
  };

  const handleAuthenticated = (username: string) => {
    hydrateAccountState(username);
    setScreen('app');
    setSessionSec(0);
    setIsStudying(true);
    setIsSummaryOpen(false);
  };

  const canLeave = () => activeTab !== 'teach' ||
    window.confirm('本轮还没完成，离开后将丢失本轮作答。确定离开吗？');

  useEffect(() => {
    if (activeTab !== 'teach' || screen !== 'app') return;
    const protectRound = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', protectRound);
    return () => window.removeEventListener('beforeunload', protectRound);
  }, [activeTab, screen]);

  const navigate = (tab: ActiveTab) => {
    if (!canLeave()) return;
    stopSpeaking();
    setActiveTab(tab);
    window.scrollTo(0, 0);
  };

  const handleLogout = async () => {
    if (!canLeave()) return;
    try {
      await logoutAccount();
    } catch {
      window.alert('未能确认退出，请重新打开桌面版并刷新页面。');
      return;
    }
    stopSpeaking();
    if (isStudying && sessionSec > 0 && currentUser) {
      addStudySessionSec(sessionSec, currentUser);
    }
    setIsStudying(false);
    setSessionSec(0);
    setIsSummaryOpen(false);
    setSettings(loadSettings());
    setCurrentUser(null);
    setDecks([]);
    setReports([]);
    setMistakes([]);
    setScreen('auth');
  };

  const announceStudyDuration = (sec: number) => {
    const text = `辛苦啦！本次学习时长为 ${formatStudyDurationChinese(sec)}，已完成的练习可在复盘本查看。`;
    speakText(text, 'zh-CN', settings.speechRate);
  };

  const handleEndStudy = () => {
    if (!canLeave()) return;
    if (activeTab === 'teach') setActiveTab('home');
    setIsStudying(false);
    const endedSec = sessionSec;
    setLastEndedSessionSec(endedSec);
    const nextTotal = addStudySessionSec(endedSec, accountId);
    setTotalStudySec(nextTotal);
    setSessionSec(0);
    setIsSummaryOpen(true);
    announceStudyDuration(endedSec);
  };

  const handleContinueStudy = () => {
    stopSpeaking();
    setIsSummaryOpen(false);
    setIsStudying(true);
  };

  const handleReturnWelcome = () => {
    stopSpeaking();
    setIsSummaryOpen(false);
    setScreen('welcome');
  };

  const handleStartDeck = (deck: Deck, specificQuestionIds?: string[]) => {
    const limit = Math.max(1, settings.questionsPerRound);
    let selected: Question[];

    if (specificQuestionIds && specificQuestionIds.length > 0) {
      const idSet = new Set(specificQuestionIds);
      selected = deck.questions.filter((q) => idSet.has(q.id));
    } else {
      selected = planRound(deck.questions, reports, mistakeIds, limit);
    }
    if (!selected.length) return;

    setActiveDeck(deck);
    setActiveQuestions(selected);
    setActiveTab('teach');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartMistakeRound = (subset?: Question[]) => {
    if (mistakes.length === 0) return;
    const selected = subset ?? planRound(mistakes.map(m => m.question), reports, mistakeIds, settings.questionsPerRound);
    const mistakeQuestions = selected.map(q => {
      const origin = mistakes.find(m => m.questionId === q.id)?.deckId;
      return decks.find(d => d.id === origin)?.questions.find(item => item.id === q.id) ?? q;
    });
    const virtualDeck: Deck = {
      id: 'deck-mistake-book',
      title: '错题本专项重练',
      description: '此前放弃或卡壳的题目，逐个攻克！',
      category: '错题本',
      icon: 'Atom',
      color: 'rose',
      isBuiltIn: true,
      createdAt: Date.now(),
      questions: mistakeQuestions,
    };
    setActiveDeck(virtualDeck);
    setActiveQuestions(mistakeQuestions);
    setActiveTab('teach');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGiveUpQuestion = (question: Question) => {
    if (!activeDeck) return;
    const updated = addMistake(activeDeck, question, accountId);
    setMistakes(updated);
  };

  const handleStartGeneratedProblem = (targetDeckId: string, question: Question) => {
    let targetDeck = decks.find((d) => d.id === targetDeckId) ?? decks[0];
    let updatedDecks: Deck[];

    if (targetDeck) {
      targetDeck = {
        ...targetDeck,
        questions: [question, ...targetDeck.questions],
      };
      updatedDecks = decks.map((d) => (d.id === targetDeck.id ? targetDeck : d));
    } else {
      targetDeck = {
        id: targetDeckId || `deck-ai-${Date.now()}`,
        title: 'AI 综合大题库',
        description: 'AI 现出的综合大题库。',
        category: '综合大题',
        icon: 'Atom',
        color: 'rose',
        isBuiltIn: false,
        createdAt: Date.now(),
        questions: [question],
      };
      updatedDecks = [targetDeck, ...decks];
    }

    setDecks(updatedDecks);
    saveDecks(updatedDecks, accountId);
    setActiveDeck(targetDeck);
    setActiveQuestions([question]);
    setActiveTab('teach');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCompleteRound = (attempts: QuestionAttempt[], totalDurationSec: number) => {
    if (!activeDeck) return;
    // Graduate questions from mistake book if completed without giving up and scored >= 75
    let nextMistakes = mistakes;
    for (const a of attempts) {
      if (!a.gaveUp && !a.skipped && a.finalFeedback.score >= 75 && mistakeIds.has(a.questionId)) {
        nextMistakes = removeMistake(a.questionId, accountId);
      }
    }
    if (nextMistakes !== mistakes) {
      setMistakes(nextMistakes);
    }

    const report = buildRoundReport(activeDeck, attempts, totalDurationSec);
    const updatedReports = saveReport(report, accountId);
    setReports(updatedReports);
    setCurrentReport(report);
    setActiveTab('review');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRetryWeak = (deckId: string, weakQuestionIds: string[]) => {
    const deck = decks.find((d) => d.id === deckId);
    if (!deck) {
      const remaining = mistakes.filter(m => weakQuestionIds.includes(m.questionId));
      if (deckId === 'deck-mistake-book' && remaining.length) {
        handleStartMistakeRound(remaining.map(m => m.question));
      } else {
        window.alert('原题已不在题库或错题本中。');
      }
      return;
    }
    handleStartDeck(deck, weakQuestionIds);
  };

  const handleSaveNewDeck = (deck: Deck) => {
    const updated = [deck, ...decks];
    setDecks(updated);
    saveDecks(updated, accountId);
  };

  const handleImportSampleDeck = () => {
    const samples = getOfficialSampleDecks();
    if (samples.length === 0) return;
    const existingIds = new Set(decks.map((d) => d.id));
    const toAdd = samples
      .filter((d) => !existingIds.has(d.id))
      .map((d) => ({ ...d, isBuiltIn: false }));
    if (toAdd.length === 0) return;
    const updated = [...toAdd, ...decks];
    setDecks(updated);
    saveDecks(updated, accountId);
  };

  const handleDeleteDeck = (deckId: string) => {
    if (!window.confirm('确定删除「' + decks.find(d => d.id === deckId)?.title + '」？复盘记录会保留。')) return;
    const updated = decks.filter((d) => d.id !== deckId);
    setDecks(updated);
    saveDecks(updated, accountId);
  };

  const handleDeleteReport = (reportId: string) => {
    if (!window.confirm('确定删除这轮复盘？掌握进度将重新计算。')) return;
    const updated = deleteReport(reportId, accountId);
    setReports(updated);
  };

  const updateQuestion = (deckId: string, questionId: string, change: (q: Question) => Question) => {
    if (!accountId || getCurrentUsername() !== accountId) throw new Error('账号已切换，未保存本次更新。');
    // A cloud refresh or another AI request may have finished while this one was in flight.
    const latest = loadDecks(accountId);
    const origin = deckId === 'deck-mistake-book' ? mistakes.find(m => m.questionId === questionId)?.deckId : deckId;
    const target = latest.find(d => d.id === origin);
    const question = target?.questions.find(q => q.id === questionId);
    if (!target || !question) throw new Error('原题已不在题库中，无法保存。');
    const updated = change(question);
    const updatedDecks = latest.map(d => d === target
      ? { ...d, questions: d.questions.map(q => q === question ? updated : q) }
      : d);
    saveDecks(updatedDecks, accountId);
    setDecks(updatedDecks);
    setActiveQuestions(prev => prev.map(q => q.id === questionId && q.prompt === question.prompt ? updated : q));
  };

  const handleSaveQuestionDiagram = (deckId: string, questionId: string, diagramSvg: string) => {
    updateQuestion(deckId, questionId, q => withQuestionDiagram(q, diagramSvg));
  };

  const handleSaveSolutionSteps = (
    deckId: string,
    questionId: string,
    steps: NonNullable<Question['solutionSteps']>
  ) => {
    updateQuestion(deckId, questionId, q => ({ ...q, solutionSteps: steps }));
  };

  if (screen === 'welcome') {
    return (
      <WelcomeScreen
        returning={!!currentUser}
        theme={settings.theme}
        onToggleTheme={handleToggleTheme}
        onStartStudy={handleStartStudy}
      />
    );
  }

  if (screen === 'auth' || !currentUser) {
    return (
      <AuthScreen
        theme={settings.theme}
        onToggleTheme={handleToggleTheme}
        onBack={() => setScreen('welcome')}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <div className="studio min-h-screen flex flex-col bg-white dark:bg-[#0E0F12] text-zinc-900 dark:text-zinc-100 transition-colors">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#0E0F12]/95 border-b border-zinc-200 dark:border-zinc-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => navigate('home')}
              className="flex items-center gap-2 cursor-pointer text-zinc-900 dark:text-zinc-100 shrink-0"
            >
              <Cat className="brand-cat" strokeWidth={1.75} />
              <span className="text-sm font-semibold tracking-tight">喵讲堂</span>
            </button>
            <span
              className="text-xs text-zinc-500 dark:text-zinc-400 shrink-0"
              title={`当前版本 ${APP_VERSION}`}
              data-testid="app-version"
            >
              {APP_VERSION}
            </span>

            <EngineSwitch settings={settings} select={handleQuickSwitchProvider}/>
          </div>

          <nav aria-label="学习导航" className="flex items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              aria-label="题库"
              onClick={() => navigate('home')}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                activeTab === 'home'
                  ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              <BookOpen className="w-4 h-4" strokeWidth={1.75} />
              <span className="hidden sm:inline">题库</span>
            </button>

            <button
              type="button"
              aria-label="复盘本" onClick={() => navigate('history')}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                activeTab === 'history'
                  ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              <History className="w-4 h-4" strokeWidth={1.75} />
              <span className="hidden sm:inline">复盘本</span>
              {reports.length > 0 && (
                <span className="text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                  {reports.length}
                </span>
              )}
            </button>

            <div className="w-px h-4 bg-zinc-200 dark:bg-zinc-800 mx-1" />

            {/* Live Study Timer + End Study Button */}
            <div className="inline-flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-900/80">
              <Clock className="w-3.5 h-3.5 text-zinc-400 shrink-0" strokeWidth={1.75} />
              <span className="text-xs font-mono font-medium text-zinc-700 dark:text-zinc-300 tabular-nums">
                {formatClockTimer(sessionSec)}
              </span>
              <button
                type="button"
                onClick={handleEndStudy}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 transition-opacity cursor-pointer"
              >
                <Square className="w-2.5 h-2.5 fill-current" />
                结束学习
              </button>
            </div>

            <button
              type="button"
              onClick={handleToggleTheme}
              className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              title="切换白日 / 黑夜模式"
              aria-label="切换主题"
            >
              {settings.theme === 'dark' ? (
                <Sun className="w-4 h-4" strokeWidth={1.75} />
              ) : (
                <Moon className="w-4 h-4" strokeWidth={1.75} />
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              title="设置"
              aria-label="打开设置"
            >
              <Settings className="w-4 h-4" strokeWidth={1.75} />
            </button>

            <div className="inline-flex items-center gap-1 pl-2 pr-1 py-1 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-600 dark:text-zinc-300">
              <User className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.75} />
              <span className="max-w-[84px] truncate font-medium">{currentUser}</span>
              <button
                type="button"
                onClick={handleLogout}
                className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 hover:text-rose-600 transition-colors cursor-pointer"
                title="退出 / 切换账号"
                aria-label="退出登录"
              >
                <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            </div>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8">
        <DeckSync key={currentUser} name={currentUser} decks={decks} setDecks={setDecks} visible={activeTab === 'home'} />
        {activeTab === 'home' && (
          <HomeView
            onSwitchEngine={handleQuickSwitchProvider}
            decks={decks}
            reports={reports}
            masteryMap={masteryMap}
            settings={settings}
            mistakes={mistakes}
            onStartDeck={handleStartDeck}
            onStartGeneratedProblem={handleStartGeneratedProblem}
            onStartMistakeRound={() => handleStartMistakeRound()}
            onOpenNewDeck={() => setIsNewDeckOpen(true)}
            onImportSampleDeck={handleImportSampleDeck}
            hasSampleDeckAvailable={getOfficialSampleDecks().length > 0}
            onDeleteDeck={handleDeleteDeck}
            onOpenSettings={() => setIsSettingsOpen(true)}
          />
        )}

        {activeTab === 'teach' && activeDeck && activeQuestions.length > 0 && (
          <TeachView
            onSwitchEngine={handleQuickSwitchProvider}
            onOpenSettings={() => setIsSettingsOpen(true)}
            deck={activeDeck}
            questions={activeQuestions}
            settings={settings}
            mistakeIds={mistakeIds}
            onGiveUpQuestion={handleGiveUpQuestion}
            onSaveSolutionSteps={handleSaveSolutionSteps}
            onSaveQuestionDiagram={handleSaveQuestionDiagram}
            onUpdateSpeechLang={(lang) => handleSaveSettings({ ...settings, speechLang: lang })}
            onCompleteRound={handleCompleteRound}
            onExit={() => navigate('home')}
          />
        )}

        {activeTab === 'review' && currentReport && (
          <ReviewView
            report={currentReport}
            onNextRound={handleStartDeck}
            decks={decks}
            onRetryWeak={handleRetryWeak}
            onGoHome={() => navigate('home')}
          />
        )}

        {activeTab === 'history' && (
          <HistoryView
            reports={reports}
            onViewReport={(r) => {
              setCurrentReport(r);
              navigate('review');
            }}
            onRetryWeak={handleRetryWeak}
            onDeleteReport={handleDeleteReport}
            onGoHome={() => navigate('home')}
          />
        )}
      </main>

      {/* Minimal Footer */}
      <footer className="py-6 text-center text-xs text-zinc-400 dark:text-zinc-600 border-t border-zinc-100 dark:border-zinc-900">
        喵讲堂 · 费曼口述练习工作台
      </footer>

      {/* Modals */}
      <DeckEditorModal
        isOpen={isNewDeckOpen}
        settings={settings}
        onClose={() => setIsNewDeckOpen(false)}
        onSaveDeck={handleSaveNewDeck}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        settings={previewProvider ? switchProviderProfile(settings,previewProvider) : settings}
        onClose={() => { setPreviewProvider(null); setIsSettingsOpen(false); }}
        onSave={handleSaveSettings}
      />

      <StudySummaryModal
        isOpen={isSummaryOpen}
        sessionSec={lastEndedSessionSec}
        totalSec={totalStudySec}
        onContinue={handleContinueStudy}
        onReturnWelcome={handleReturnWelcome}
        onReplayVoice={() => announceStudyDuration(lastEndedSessionSec)}
      />
    </div>
  );
}
