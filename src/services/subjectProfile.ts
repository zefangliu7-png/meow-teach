import type { AnalysisScope, Deck, Question } from '../types';

export type SubjectKind = 'mechanics' | 'electrical' | 'math' | 'cs' | 'general';

export interface SubjectProfile {
  kind: SubjectKind;
  name: string;
  walkthroughTitle: string;
  regenerateBtn: string;
  generateBtn: string;
  generatingText: string;
  aiTooltipLocal: string;
  aiTooltipReady: string;
  zoomTitle: string;
  zoomAriaLabel: string;
  legendHeading: string;
  diagramCaption: string;
  fallbackIntuition: string;
  scopeLabels: Record<AnalysisScope, string>;
}

const PROFILES: Record<SubjectKind, SubjectProfile> = {
  mechanics: {
    kind: 'mechanics',
    name: '力学',
    walkthroughTitle: '图文联动 · 分步受力详解',
    regenerateBtn: 'AI 重绘分步受力图',
    generateBtn: 'AI 生成分步受力图详解',
    generatingText: '正在绘制分步受力图…',
    aiTooltipLocal: '在右上角设置中配置 DeepSeek / Gemini API Key 即可实时生成分步受力图详解',
    aiTooltipReady: '使用当前 AI 引擎（DeepSeek / Gemini）按教材级受力图规范生成分步详解',
    zoomTitle: '放大查看受力图',
    zoomAriaLabel: '受力分析图放大预览',
    legendHeading: '本步受力 / 矢量图例',
    diagramCaption: '力学示意图',
    fallbackIntuition: '抓住这一步的核心受力与运动关系，就能顺利衔接到下一步方程。',
    scopeLabels: {
      system: '整体分析',
      isolated: '隔离体受力',
      kinematics: '运动学约束',
      energy: '能量 / 虚功',
      math: '方程推导',
    },
  },
  electrical: {
    kind: 'electrical',
    name: '电工学',
    walkthroughTitle: '图文联动 · 分步电路详解',
    regenerateBtn: 'AI 重绘电路 / 相量图',
    generateBtn: 'AI 生成分步电路详解',
    generatingText: '正在绘制电路 / 相量图…',
    aiTooltipLocal: '在右上角设置中配置 DeepSeek / Gemini API Key 即可实时生成分步电路图解',
    aiTooltipReady: '使用当前 AI 引擎（DeepSeek / Gemini）按教材级电路 / 相量图规范生成分步详解',
    zoomTitle: '放大查看电路 / 相量图',
    zoomAriaLabel: '电路与相量示意图放大预览',
    legendHeading: '本步电学量 / 相量图例',
    diagramCaption: '电路 / 相量示意图',
    fallbackIntuition: '抓住这一步的核心电路定律与等效关系，就能顺利衔接到下一步方程。',
    scopeLabels: {
      system: '全电路分析',
      isolated: '局部 / 等效分析',
      kinematics: '相量 / 相位关系',
      energy: '功率与能量守恒',
      math: '方程推导',
    },
  },
  math: {
    kind: 'math',
    name: '数学',
    walkthroughTitle: '图文联动 · 分步推导详解',
    regenerateBtn: 'AI 重绘几何 / 示意图',
    generateBtn: 'AI 生成分步推导详解',
    generatingText: '正在绘制分步示意图…',
    aiTooltipLocal: '在右上角设置中配置 DeepSeek / Gemini API Key 即可实时生成分步推导详解',
    aiTooltipReady: '使用当前 AI 引擎（DeepSeek / Gemini）生成分步图文推导详解',
    zoomTitle: '放大查看示意图',
    zoomAriaLabel: '数学示意图放大预览',
    legendHeading: '本步符号与参数图例',
    diagramCaption: '几何 / 函数示意图',
    fallbackIntuition: '抓住这一步的核心变换与定理条件，就能顺利衔接到下一步推导。',
    scopeLabels: {
      system: '整体思路',
      isolated: '局部化简',
      kinematics: '变换 / 递推关系',
      energy: '积分 / 极值法',
      math: '代数推导',
    },
  },
  cs: {
    kind: 'cs',
    name: '计算机',
    walkthroughTitle: '图文联动 · 分步原理解析',
    regenerateBtn: 'AI 重绘结构 / 流程图',
    generateBtn: 'AI 生成分步原理解析',
    generatingText: '正在绘制结构 / 流程图…',
    aiTooltipLocal: '在右上角设置中配置 DeepSeek / Gemini API Key 即可实时生成分步原理解析',
    aiTooltipReady: '使用当前 AI 引擎（DeepSeek / Gemini）生成分步结构与流程解析',
    zoomTitle: '放大查看结构图',
    zoomAriaLabel: '结构与流程图放大预览',
    legendHeading: '本步核心概念与状态图例',
    diagramCaption: '结构 / 流程示意图',
    fallbackIntuition: '抓住这一步的核心数据结构与状态转移，就能顺利贯通整个原理。',
    scopeLabels: {
      system: '全局架构',
      isolated: '模块 / 状态拆解',
      kinematics: '执行流程',
      energy: '复杂度分析',
      math: '形式化推导',
    },
  },
  general: {
    kind: 'general',
    name: '通用学科',
    walkthroughTitle: '图文联动 · 分步图解详析',
    regenerateBtn: 'AI 重绘分步示意图',
    generateBtn: 'AI 生成分步图解详解',
    generatingText: '正在绘制分步示意图…',
    aiTooltipLocal: '在右上角设置中配置 DeepSeek / Gemini API Key 即可实时生成分步图解详解',
    aiTooltipReady: '使用当前 AI 引擎（DeepSeek / Gemini）生成分步图文详解',
    zoomTitle: '放大查看示意图',
    zoomAriaLabel: '步骤示意图放大预览',
    legendHeading: '本步关键量 / 概念图例',
    diagramCaption: '示意图',
    fallbackIntuition: '抓住这一步的核心原理与逻辑关系，就能顺利衔接到下一步。',
    scopeLabels: {
      system: '整体分析',
      isolated: '局部拆解',
      kinematics: '关联推导',
      energy: '核心定理',
      math: '方程推导',
    },
  },
};

const ELECTRICAL_RE =
  /电工|电路|电子|模电|数电|相量|交流|三相|戴维南|诺顿|基尔霍夫|kvl|kcl|电压源|电流源|阻抗|功率因数|变压器|磁路|铁心|互感器|电动机|电容|电感|欧姆定律|移相/i;

const MECHANICS_RE =
  /理论力学|材料力学|工程力学|流体力学|动力学|静力学|运动学|受力|达朗贝尔|虚位移|拉格朗日|质心|转动惯量|刚体|滑轮|滚轮|斜面|角加速度|惯性力|摩擦/i;

const MATH_RE =
  /高数|高等数学|微积分|线性代数|概率论|数理统计|微分方程|复变函数|级数|矩阵|特征值|拉普拉斯|傅里叶|泰勒/i;

const CS_RE =
  /计算机|数据结构|算法|操作系统|计算机网络|组成原理|数据库|编译原理|二叉树|tcp|http|进程|线程|缓存|哈希/i;

export interface SubjectHint {
  deckTitle?: string;
  deckCategory?: string;
  question?: Pick<Question, 'title' | 'prompt' | 'tags'>;
}

/**
 * Automatically identifies the academic discipline from deck metadata and/or question content,
 * returning tailored UI terminology so buttons, badges, and legends always match the subject.
 */
export function detectSubjectProfile(hint: SubjectHint): SubjectProfile {
  const primaryText = [
    hint.deckCategory ?? '',
    hint.deckTitle ?? '',
    ...(hint.question?.tags ?? []),
    hint.question?.title ?? '',
  ].join(' ');

  // Check primary metadata (category, title, tags) first for high precision
  if (ELECTRICAL_RE.test(primaryText)) return PROFILES.electrical;
  if (MECHANICS_RE.test(primaryText)) return PROFILES.mechanics;
  if (CS_RE.test(primaryText)) return PROFILES.cs;
  if (MATH_RE.test(primaryText)) return PROFILES.math;

  // Fallback to question prompt body if metadata was generic
  const promptText = hint.question?.prompt ?? '';
  if (ELECTRICAL_RE.test(promptText)) return PROFILES.electrical;
  if (MECHANICS_RE.test(promptText)) return PROFILES.mechanics;
  if (CS_RE.test(promptText)) return PROFILES.cs;
  if (MATH_RE.test(promptText)) return PROFILES.math;

  return PROFILES.general;
}

export function getSubjectProfileForDeck(
  deck?: Pick<Deck, 'title' | 'category'> | null,
  question?: Pick<Question, 'title' | 'prompt' | 'tags'>
): SubjectProfile {
  return detectSubjectProfile({
    deckTitle: deck?.title,
    deckCategory: deck?.category,
    question,
  });
}
