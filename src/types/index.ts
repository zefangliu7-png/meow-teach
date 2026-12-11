export type Difficulty = 'easy' | 'medium' | 'hard';

export interface KeyPoint {
  id: string;
  /** Short title of the concept / point */
  label: string;
  /** Clear Feynman-style explanation for gap review */
  explanation: string;
  /** Keywords/synonyms used for offline/demo semantic matching */
  keywords: string[];
  /** Common misconception or exam trap */
  pitfall?: string;
}

export interface Question {
  id: string;
  title: string;
  prompt: string;
  difficulty: Difficulty;
  tags: string[];
  hint?: string;
  keyPoints: KeyPoint[];
  /** Ideal concise model explanation */
  modelAnswer: string;
  /** Plain-language analogy for Feynman review */
  analogy?: string;
}

export interface Deck {
  id: string;
  title: string;
  description: string;
  category: string;
  icon: string;
  color: string;
  isBuiltIn?: boolean;
  createdAt: number;
  questions: Question[];
}

export type PointStatus = 'mastered' | 'partial' | 'missed';

export interface KeyPointAssessment {
  pointId: string;
  label: string;
  status: PointStatus;
  comment: string;
}

export interface FeedbackResult {
  score: number; // 0 - 100
  accuracyScore: number; // 0 - 100
  completenessScore: number; // 0 - 100
  clarityScore: number; // 0 - 100
  praise: string;
  summary: string;
  pointAssessments: KeyPointAssessment[];
  followUpQuestion?: string;
  suggestions: string[];
  /** 'ai' if evaluated by LLM, 'local' if evaluated by offline semantic engine */
  engine: 'ai' | 'local';
}

export interface DialogueTurn {
  role: 'user' | 'mentor';
  content: string;
  timestamp: number;
  feedback?: FeedbackResult;
}

export interface QuestionAttempt {
  questionId: string;
  questionTitle: string;
  questionPrompt: string;
  skipped: boolean;
  durationSec: number;
  turns: DialogueTurn[];
  finalFeedback: FeedbackResult;
}

export interface GapItem {
  questionId: string;
  questionTitle: string;
  pointId: string;
  pointLabel: string;
  status: 'partial' | 'missed';
  userSaidSummary: string;
  clearExplanation: string;
  pitfall?: string;
  analogy?: string;
}

export interface RoundReport {
  id: string;
  deckId: string;
  deckTitle: string;
  completedAt: number;
  totalDurationSec: number;
  averageScore: number;
  attempts: QuestionAttempt[];
  gaps: GapItem[];
  overallSummary: string;
  studyPlan: string[];
  weakQuestionIds: string[];
}

export type AIProvider = 'local' | 'gemini' | 'openai';

export type Strictness = 'gentle' | 'standard' | 'strict';

export interface AppSettings {
  provider: AIProvider;
  apiKey: string;
  /** For OpenAI-compatible endpoints (OpenAI, DeepSeek, Moonshot, Ollama, etc.) */
  baseUrl: string;
  model: string;
  strictness: Strictness;
  speechLang: 'zh-CN' | 'en-US';
  autoSpeakFeedback: boolean;
  speechRate: number;
  theme: 'light' | 'dark' | 'system';
  questionsPerRound: number;
}

export type CatMood = 'idle' | 'listening' | 'thinking' | 'happy' | 'curious' | 'proud' | 'comfort';

export type ActiveTab = 'home' | 'teach' | 'review' | 'history';
