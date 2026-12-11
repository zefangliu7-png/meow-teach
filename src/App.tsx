import { useEffect, useMemo, useState } from 'react';
import { BookOpen, History, Moon, Settings, Sun } from 'lucide-react';
import type { ActiveTab, AppSettings, Deck, Question, QuestionAttempt, RoundReport } from './types';
import {
  deleteReport,
  getMasteryByQuestion,
  loadDecks,
  loadReports,
  loadSettings,
  saveDecks,
  saveReport,
  saveSettings,
} from './services/storage';
import { buildRoundReport } from './services/synthesis';
import { CatMascot } from './components/CatMascot';
import { HomeView } from './components/HomeView';
import { TeachView } from './components/TeachView';
import { ReviewView } from './components/ReviewView';
import { HistoryView } from './components/HistoryView';
import { DeckEditorModal } from './components/DeckEditorModal';
import { SettingsModal } from './components/SettingsModal';

export default function App() {
  const [decks, setDecks] = useState<Deck[]>(() => loadDecks());
  const [reports, setReports] = useState<RoundReport[]>(() => loadReports());
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());

  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [activeDeck, setActiveDeck] = useState<Deck | null>(null);
  const [activeQuestions, setActiveQuestions] = useState<Question[]>([]);
  const [currentReport, setCurrentReport] = useState<RoundReport | null>(null);

  const [isNewDeckOpen, setIsNewDeckOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const masteryMap = useMemo(() => getMasteryByQuestion(reports), [reports]);

  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  const handleSaveSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const handleToggleTheme = () => {
    const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
    handleSaveSettings({ ...settings, theme: nextTheme });
  };

  const handleStartDeck = (deck: Deck, specificQuestionIds?: string[]) => {
    let selected = deck.questions;
    if (specificQuestionIds && specificQuestionIds.length > 0) {
      const idSet = new Set(specificQuestionIds);
      selected = deck.questions.filter((q) => idSet.has(q.id));
    } else {
      selected = deck.questions.slice(0, Math.max(1, settings.questionsPerRound));
    }
    if (selected.length === 0) selected = deck.questions;

    setActiveDeck(deck);
    setActiveQuestions(selected);
    setActiveTab('teach');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCompleteRound = (attempts: QuestionAttempt[], totalDurationSec: number) => {
    if (!activeDeck) return;
    const report = buildRoundReport(activeDeck, attempts, totalDurationSec);
    const updatedReports = saveReport(report);
    setReports(updatedReports);
    setCurrentReport(report);
    setActiveTab('review');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRetryWeak = (deckId: string, weakQuestionIds: string[]) => {
    const deck = decks.find((d) => d.id === deckId);
    if (!deck) {
      setActiveTab('home');
      return;
    }
    handleStartDeck(deck, weakQuestionIds);
  };

  const handleSaveNewDeck = (deck: Deck) => {
    const updated = [deck, ...decks];
    setDecks(updated);
    saveDecks(updated);
  };

  const handleDeleteDeck = (deckId: string) => {
    const updated = decks.filter((d) => d.id !== deckId);
    setDecks(updated);
    saveDecks(updated);
  };

  const handleDeleteReport = (reportId: string) => {
    const updated = deleteReport(reportId);
    setReports(updated);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FDFBF7] dark:bg-[#141519] text-stone-900 dark:text-stone-100 transition-colors">
      {/* Sticky Navigation */}
      <header className="sticky top-0 z-30 backdrop-blur-md bg-[#FDFBF7]/85 dark:bg-[#141519]/85 border-b border-stone-200/70 dark:border-stone-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-2.5 cursor-pointer group"
          >
            <CatMascot mood="idle" size="sm" className="w-9 h-9" />
            <div className="text-left">
              <div className="text-base font-extrabold tracking-tight text-stone-900 dark:text-stone-50 leading-none">
                喵讲堂 <span className="text-orange-500 font-semibold text-xs">MeowTeach</span>
              </div>
              <div className="text-[11px] text-stone-400 hidden sm:block mt-0.5">
                费曼语音讲题学习助手
              </div>
            </div>
          </button>

          <nav className="flex items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                activeTab === 'home'
                  ? 'bg-orange-100/80 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300'
                  : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              <span>题库</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                activeTab === 'history'
                  ? 'bg-orange-100/80 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300'
                  : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
              }`}
            >
              <History className="w-4 h-4" />
              <span>复盘本</span>
              {reports.length > 0 && (
                <span className="text-[11px] px-1.5 py-0.2 rounded-full bg-stone-200 dark:bg-stone-700 text-stone-700 dark:text-stone-200">
                  {reports.length}
                </span>
              )}
            </button>

            <div className="w-px h-5 bg-stone-200 dark:bg-stone-700 mx-1" />

            <button
              type="button"
              onClick={handleToggleTheme}
              className="p-2 rounded-xl text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
              title="切换深色/浅色主题"
              aria-label="切换主题"
            >
              {settings.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              className="p-2 rounded-xl text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
              title="设置"
              aria-label="打开设置"
            >
              <Settings className="w-4 h-4" />
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {activeTab === 'home' && (
          <HomeView
            decks={decks}
            reports={reports}
            masteryMap={masteryMap}
            settings={settings}
            onStartDeck={handleStartDeck}
            onOpenNewDeck={() => setIsNewDeckOpen(true)}
            onDeleteDeck={handleDeleteDeck}
            onOpenSettings={() => setIsSettingsOpen(true)}
          />
        )}

        {activeTab === 'teach' && activeDeck && activeQuestions.length > 0 && (
          <TeachView
            deck={activeDeck}
            questions={activeQuestions}
            settings={settings}
            onUpdateSpeechLang={(lang) => handleSaveSettings({ ...settings, speechLang: lang })}
            onCompleteRound={handleCompleteRound}
            onExit={() => setActiveTab('home')}
          />
        )}

        {activeTab === 'review' && currentReport && (
          <ReviewView
            report={currentReport}
            onRetryWeak={handleRetryWeak}
            onGoHome={() => setActiveTab('home')}
          />
        )}

        {activeTab === 'history' && (
          <HistoryView
            reports={reports}
            onViewReport={(r) => {
              setCurrentReport(r);
              setActiveTab('review');
            }}
            onRetryWeak={handleRetryWeak}
            onDeleteReport={handleDeleteReport}
            onGoHome={() => setActiveTab('home')}
          />
        )}
      </main>

      {/* Subtle Footer */}
      <footer className="py-5 text-center text-xs text-stone-400 dark:text-stone-500 border-t border-stone-200/50 dark:border-stone-800/70">
        喵讲堂 MeowTeach · 费曼学习法语音讲题助手 · 数据纯本地存储，支持离线 PWA 安装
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
        settings={settings}
        onClose={() => setIsSettingsOpen(false)}
        onSave={handleSaveSettings}
      />
    </div>
  );
}
