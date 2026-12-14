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

export type AnalysisScope = 'system' | 'isolated' | 'kinematics' | 'energy' | 'math';

export type ForceColorKind =
  | 'gravity'
  | 'normal'
  | 'tension'
  | 'friction'
  | 'inertia'
  | 'external'
  | 'motion';

export interface ForceLegendItem {
  /** Math symbol, e.g. "$F_f$" or "$T_1$" */
  symbol: string;
  /** Concise physical meaning & direction */
  meaning: string;
  color: ForceColorKind;
}

export interface SolutionStep {
  id: string;
  /** Step title, e.g. "隔离均质圆柱，画受力分析图并列方程" */
  title: string;
  /** Analysis scope badge: 整体分析 / 隔离体分析 / 运动学分析 / 能量与虚功 / 联立求解 */
  scope: AnalysisScope;
  /** Exact object being analyzed in this step */
  targetObject: string;
  /** Why we choose this object / method in this step */
  intuition: string;
  /** Detailed step-by-step derivation with LaTeX */
  derivation: string;
  /** Highlighted core equations for this step */
  keyEquations?: string[];
  /** Color-coded legend matching the forces/vectors in fbdSvg */
  forceLegend?: ForceLegendItem[];
  /** Inline SVG Free-Body Diagram specifically for THIS step's object */
  fbdSvg?: string;
  /** Common pitfall or sign trap in this step */
  pitfall?: string;
}

export interface Question {
  id: string;
  title: string;
  prompt: string;
  difficulty: Difficulty;
  tags: string[];
  /** Optional inline SVG mechanics diagram */
  diagramSvg?: string;
  hint?: string;
  keyPoints: KeyPoint[];
  /** Optional detailed step-by-step illustrated walkthrough with per-step FBDs */
  solutionSteps?: SolutionStep[];
  /** Ideal concise model explanation */
  modelAnswer: string;
  /** Plain-language analogy for Feynman review */
  analogy?: string;
}

export interface ChapterOption {
  id: string;
  label: string;
  focus: string;
}

export interface Deck {
  id: string;
  title: string;
  description: string;
  category: string;
  icon: string;
  color: string;
  isBuiltIn?: boolean;
  /** Filename inside the unified local decks/ folder (e.g. "theoretical-mechanics-dynamics.json") */
  sourceFile?: string;
  /** Optional subject-specific prompt guide for AI comprehensive problem generation */
  subjectGuide?: string;
  /** Optional chapter list for subject-specific AI problem generation */
  chapters?: ChapterOption[];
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

export type PersuasionVerdict = 'convincing' | 'needs_bridge' | 'unconvincing';

/** Transient composer state only. Reports store photo metadata on DialogueTurn. */
export interface SolutionPhoto {
  id: string;
  name: string;
  dataUrl: string;
  mimeType: string;
  size: number;
}

export interface FeedbackResult {
  score: number; // 0 - 100
  accuracyScore: number; // 0 - 100
  completenessScore: number; // 0 - 100
  clarityScore: number; // 0 - 100
  persuasionScore?: number; // 0 - 100
  persuasionVerdict?: PersuasionVerdict;
  persuasionComment?: string;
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
  inputMode?: 'voice_text' | 'photo' | 'hybrid';
  photoCount?: number;
  photoNames?: string[];
}

export interface QuestionAttempt {
  questionId: string;
  questionTitle: string;
  questionPrompt: string;
  skipped: boolean;
  gaveUp?: boolean;
  durationSec: number;
  turns: DialogueTurn[];
  finalFeedback: FeedbackResult;
}

export interface MistakeItem {
  questionId: string;
  deckId: string;
  deckTitle: string;
  question: Question;
  addedAt: number;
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

export type AIProvider = 'local' | 'deepseek' | 'qwen' | 'siliconflow' | 'gemini' | 'openai';

export interface ProviderProfile {

  model: string;
}

export type Strictness = 'gentle' | 'standard' | 'strict';

export interface AppSettings {
  provider: AIProvider;
  configured: AIProvider[];
  model: string;
  /** Only non-sensitive model preferences are stored in the browser. */
  profiles?: Partial<Record<Exclude<AIProvider, 'local'>, ProviderProfile>>;
  strictness: Strictness;
  speechLang: 'zh-CN' | 'en-US';
  autoSpeakFeedback: boolean;
  speechRate: number;
  theme: 'light' | 'dark' | 'system';
  questionsPerRound: number;
}

export type CatMood = 'idle' | 'listening' | 'thinking' | 'happy' | 'curious' | 'proud' | 'comfort';

export type ActiveTab = 'home' | 'teach' | 'review' | 'history';
