import type {
  AnalysisScope,
  AppSettings,
  Deck,
  DialogueTurn,
  FeedbackResult,
  ForceColorKind,
  KeyPointAssessment,
  PointStatus,
  Question,
  SolutionStep,
  Strictness,
} from '../types';
import {
  MECHANICS_SOLUTION_SYSTEM_GUIDE,
  buildDetailedSolutionUserPrompt,
} from './deepseekGuide';
import {
  ELECTRICAL_SOLUTION_SYSTEM_GUIDE,
  GENERAL_SOLUTION_SYSTEM_GUIDE,
} from './electricalGuide';
import { parseAndRenderCircuitSpec } from './circuitRenderer';
import { parseAndRenderFbdSpec } from './fbdRenderer';
import { parseAndRenderSceneDiagram } from './sceneDiagramRenderer';
import { getSubjectProfileForDeck } from './subjectProfile';

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\s,，。！？!?;；:：、()（）[\]【】"'“”‘’`~·\-_/\\]+/g, ' ')
    .trim();
}

function getStrictnessMultiplier(strictness: Strictness): number {
  if (strictness === 'gentle') return 1.08;
  if (strictness === 'strict') return 0.9;
  return 1.0;
}

/**
 * Offline / Demo Semantic Evaluator.
 * Evaluates a user's explanation against structured key points with keyword coverage,
 * reasoning connectors, and explanation depth so the app works immediately with zero setup.
 */
export function evaluateLocally(
  question: Question,
  userExplanation: string,
  previousTurns: DialogueTurn[],
  strictness: Strictness = 'standard'
): FeedbackResult {
  // Combine all user turns in this question so follow-up clarifications count toward mastery
  const combinedUserText = [
    ...previousTurns.filter((t) => t.role === 'user').map((t) => t.content),
    userExplanation,
  ].join(' ');

  const normalized = normalizeText(combinedUserText);
  const rawLen = combinedUserText.replace(/\s+/g, '').length;

  const pointAssessments: KeyPointAssessment[] = question.keyPoints.map((kp) => {
    const matchedKeywords = kp.keywords.filter((kw) =>
      normalized.includes(normalizeText(kw))
    );
    const ratio = kp.keywords.length > 0 ? matchedKeywords.length / kp.keywords.length : 0;

    let status: PointStatus = 'missed';
    let comment = `还没提到「${kp.label}」，本轮结束后猫猫会重点帮你梳理这一块！`;

    if (matchedKeywords.length >= 2 || ratio >= 0.45) {
      status = 'mastered';
      comment = `讲到了核心点（命中关键词：${matchedKeywords.slice(0, 3).join('、')}），表达很到位！`;
    } else if (matchedKeywords.length === 1 || ratio > 0) {
      status = 'partial';
      comment = `提到了「${matchedKeywords[0]}」，但还可以把背后的逻辑再展开讲透一点。`;
    }

    return {
      pointId: kp.id,
      label: kp.label,
      status,
      comment,
    };
  });

  const masteredCount = pointAssessments.filter((p) => p.status === 'mastered').length;
  const partialCount = pointAssessments.filter((p) => p.status === 'partial').length;
  const totalPoints = Math.max(1, pointAssessments.length);

  const completenessRaw = Math.round(
    ((masteredCount + partialCount * 0.5) / totalPoints) * 100
  );

  // Check logical connectors for clarity score
  const logicMarkers = ['因为', '所以', '因此', '如果', '但是', '不过', '比如', '就像', '首先', '其次', '也就是说', '本质', 'because', 'so', 'therefore', 'for example'];
  const markerHits = logicMarkers.filter((m) => combinedUserText.toLowerCase().includes(m)).length;
  const lengthScore = rawLen === 0 ? 0 : Math.min(75, Math.round((rawLen / 95) * 75));
  const clarityRaw = rawLen < 8 ? 15 : Math.min(100, lengthScore + Math.min(25, markerHits * 9));

  const accuracyRaw =
    rawLen < 8
      ? 10
      : Math.min(
          100,
          Math.round(completenessRaw * 0.72 + (masteredCount > 0 ? 28 : partialCount > 0 ? 18 : 8))
        );

  const mult = getStrictnessMultiplier(strictness);
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n * mult)));

  const accuracyScore = clamp(accuracyRaw);
  const completenessScore = clamp(completenessRaw);
  const clarityScore = clamp(clarityRaw);
  const score = Math.round(accuracyScore * 0.4 + completenessScore * 0.4 + clarityScore * 0.2);

  const missedPoints = pointAssessments.filter((p) => p.status === 'missed');
  const partialPoints = pointAssessments.filter((p) => p.status === 'partial');
  const focusPoint = missedPoints[0] ?? partialPoints[0];

  let praise = '喵~ 勇敢开口讲出来就已经赢过死记硬背啦！';
  let summary = '';

  if (score >= 85) {
    praise = '太棒了喵！你已经完全抓住这道题的灵魂，讲得像小老师一样清楚！';
    summary = `你准确覆盖了 ${masteredCount}/${totalPoints} 个核心要点，逻辑清晰流畅。`;
  } else if (score >= 60) {
    praise = '讲得很不错喵！大方向已经稳稳拿捏，再补齐一点细节就满分啦~';
    summary = `目前已讲透 ${masteredCount} 个要点、部分涉及 ${partialCount} 个要点，还有 ${missedPoints.length} 个盲区可以顺手补上。`;
  } else if (rawLen >= 10) {
    praise = '谢谢你认真讲给猫猫听！发现卡壳的地方正是费曼学习法最有价值的时刻~';
    summary = `你已经迈出了第一步，不过还有 ${missedPoints.length + partialPoints.length} 个关键概念没完全展开。别担心，可以先试着回答猫猫的小追问，或者留到本轮结束一起梳理！`;
  } else {
    praise = '没关系喵，一时讲不出来很正常！';
    summary = '这段讲解有点短，猫猫还没听够呢。可以看看提示再试着说两句，或者直接标记跳过进入本轮盲区梳理。';
  }

  let followUpQuestion: string | undefined;
  if (focusPoint) {
    const kpData = question.keyPoints.find((k) => k.id === focusPoint.pointId);
    followUpQuestion =
      focusPoint.status === 'missed'
        ? `猫猫有个小疑惑：关于「${focusPoint.label}」，你能再给我举个例子或者讲讲为什么吗？${kpData?.pitfall ? `（小提示：注意区分常见误区哦）` : ''}`
        : `你刚才提到了「${focusPoint.label}」的边边，能再往深里给猫猫解释一下它的因果逻辑吗？`;
  }

  const suggestions: string[] = [];
  if (missedPoints.length > 0) {
    suggestions.push(`补充说明：${missedPoints.map((m) => m.label).join('；')}`);
  }
  if (partialPoints.length > 0) {
    suggestions.push(`展开细节：把「${partialPoints[0].label}」背后的原因再讲具体些`);
  }
  if (markerHits < 2) {
    suggestions.push('试着用“因为……所以……”或“打个比方……”连接你的思路，听众会更容易懂！');
  }
  if (suggestions.length === 0) {
    suggestions.push('讲解非常扎实！可以试着再精炼成 30 秒电梯演讲版本挑战自己。');
  }

  return {
    score,
    accuracyScore,
    completenessScore,
    clarityScore,
    praise,
    summary,
    pointAssessments,
    followUpQuestion,
    suggestions,
    engine: 'local',
  };
}

function buildEvaluationPrompt(
  question: Question,
  userExplanation: string,
  previousTurns: DialogueTurn[],
  strictness: Strictness
): string {
  const strictnessText =
    strictness === 'gentle'
      ? '风格温柔鼓励，多肯定用户的闪光点，温和引导盲区。'
      : strictness === 'strict'
        ? '风格严谨细致，像专业面试官/导师一样指出逻辑漏洞和概念不精确之处，但保持友好。'
        : '风格温暖、清晰、像一只聪明又耐心的猫猫学伴，既给鼓励也一针见血指出没讲透的地方。';

  const historyText = previousTurns
    .map((t) => `${t.role === 'user' ? '学习者讲解' : '猫猫反馈'}: ${t.content}`)
    .join('\n');

  const pointsText = question.keyPoints
    .map((kp, i) => `${i + 1}. [id=${kp.id}] ${kp.label}：${kp.explanation}`)
    .join('\n');

  const isCalcProblem =
    question.tags.some((t) => /综合计算|大题|计算|动静法|拉格朗日|碰撞|振动|非惯性系|纯滚动/.test(t)) ||
    /求：|试求|求\(|微分方程|角加速度|约束力|固有圆频率/.test(question.prompt);

  const calcGuidance = isCalcProblem
    ? `
【综合计算大题专项评估规则（非常重要！）】
1. 这是一道工科理论力学综合计算大题，不要只用“概念大白话/打比方”的标准评判，请重点核查学习者的：
   - ① 自由度与定理/方法选择是否合理（如动能定理求导、动静法取矩、拉格朗日方程等）；
   - ② 运动学与约束关系有没有漏（如纯滚动 a_C=αR、剪断瞬时 ω=0、绝对速度合成等）；
   - ③ 核心方程的列写、取矩点/投影方向选择、惯性力方向与正负号是否正确。
2. 学习者是通过语音/口语讲题的，类似“二分之一 m R 平方”“m g sin theta”“对质心 C 取矩”等口语化数学表达完全合法，请按物理和数学实质给分，不要苛求书面排版符号。
3. 你输出的所有数学公式和物理量（如 $m_1$、$a_C$、$\\alpha$、$\\frac{1}{2}mR^2$、$\\ddot{\\theta}$）请一律用标准 LaTeX \`$...$\` 包裹，绝不要使用容易乱码的 Unicode 组合字符（如 ẋ、θ̈）。注意：因为最终输出是 JSON，所有 LaTeX 反斜杠必须双写转义（如 \`\\\\alpha\`、\`\\\\frac{1}{2}\`、\`\\\\theta\`）。
4. 追问（followUpQuestion）请采用“分步脚手架式追问”，直接针对他漏掉或卡壳的那一步引导（例如：“你已经找到了两个自由度，那接下来隔离圆轮对哪个点取矩才能直接消去未知摩擦力呢？”）。`
    : '';

  return `你是一位精通费曼学习法与工科《理论力学》的 AI 听众“猫猫”。学习者正在用口语给你讲题，你需要认真倾听、评估，并给出精准反馈。
${strictnessText}${calcGuidance}

【题目】
标题：${question.title}
情境：${question.prompt}

【参考核心要点】
${pointsText}

【参考答案】
${question.modelAnswer}

${historyText ? `【此前对话】\n${historyText}\n` : ''}
【学习者本轮讲解】
${userExplanation}

请严格以 JSON 格式输出评估结果（不要包含 markdown 代码块标记之外的多余文本），字段结构如下：
{
  "score": 0到100的整数,
  "accuracyScore": 0到100的整数,
  "completenessScore": 0到100的整数,
  "clarityScore": 0到100的整数,
  "praise": "一句温暖具体的猫猫式夸奖或安抚",
  "summary": "2-3句总结学习者讲清楚了什么、哪里还模糊或有误",
  "pointAssessments": [
    {
      "pointId": "对应核心要点的id",
      "label": "核心要点标题",
      "status": "mastered | partial | missed",
      "comment": "针对该要点的一句话点评"
    }
  ],
  "followUpQuestion": "如果有未讲透的要点，提出1个苏格拉底式追问引导用户自己想到；若已全部讲透可留空字符串",
  "suggestions": ["具体改进建议1", "具体改进建议2"]
}`;
}

/**
 * Repairs unescaped LaTeX backslashes (e.g. \alpha, \frac, \theta, \ddot) and
 * raw control characters inside JSON string literals so JSON.parse succeeds
 * without corrupting LaTeX commands like \frac or \theta into \f / \t.
 */
export function repairJsonLatexEscapes(jsonStr: string): string {
  let out = '';
  let inString = false;
  let i = 0;
  const len = jsonStr.length;

  while (i < len) {
    const ch = jsonStr[i];

    if (!inString) {
      if (ch === '"') {
        inString = true;
      }
      out += ch;
      i += 1;
      continue;
    }

    // Inside a JSON string literal
    if (ch === '"') {
      inString = false;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '\n') {
      out += '\\n';
      i += 1;
      continue;
    }
    if (ch === '\r') {
      out += '\\r';
      i += 1;
      continue;
    }
    if (ch === '\t') {
      out += '\\t';
      i += 1;
      continue;
    }

    if (ch === '\\' && i + 1 < len) {
      const next = jsonStr[i + 1];

      // Already escaped backslash, quote, or slash -> preserve as-is
      if (next === '\\' || next === '"' || next === '/') {
        out += ch + next;
        i += 2;
        continue;
      }

      // Valid unicode escape \uXXXX
      if (next === 'u' && i + 5 < len && /^[0-9a-fA-F]{4}$/.test(jsonStr.slice(i + 2, i + 6))) {
        out += jsonStr.slice(i, i + 6);
        i += 6;
        continue;
      }

      // Ambiguous JSON escapes (\b, \f, \n, \r, \t):
      // If followed by ASCII letters, it's almost certainly a LaTeX command like \frac, \theta, \beta, \rho, \neq, \times, \text
      if (next === 'b' || next === 'f' || next === 'n' || next === 'r' || next === 't') {
        const afterNext = i + 2 < len ? jsonStr[i + 2] : '';
        if (/[a-zA-Z]/.test(afterNext)) {
          out += '\\\\' + next;
          i += 2;
          continue;
        }
        out += ch + next;
        i += 2;
        continue;
      }

      // Any other escape like \alpha, \sin, \cdot, \ddot, \omega, \{, \} -> invalid in JSON, double-escape it
      out += '\\\\' + next;
      i += 2;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

export function extractJsonObject(raw: string): Record<string, unknown> {
  const cleaned = raw.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('AI 响应中未找到有效 JSON');
  }
  const slice = cleaned.slice(start, end + 1);
  // Always repair LaTeX escapes first so \frac / \theta aren't silently corrupted into formfeed/tab
  try {
    return JSON.parse(repairJsonLatexEscapes(slice)) as Record<string, unknown>;
  } catch {
    return JSON.parse(slice) as Record<string, unknown>;
  }
}

/**
 * Fetches available Gemini generateContent models for the user's API key,
 * prioritizing active Flash models.
 */
export async function fetchAvailableGeminiModels(apiKey: string): Promise<string[]> {
  const key = apiKey.trim();
  if (!key) throw new Error('请先输入 Gemini API Key');
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`获取模型列表失败 (${res.status}): ${errText.slice(0, 140)}`);
  }
  const data = (await res.json()) as {
    models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
  };
  const models = (data.models ?? [])
    .filter(
      (m) =>
        typeof m.name === 'string' &&
        Array.isArray(m.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes('generateContent')
    )
    .map((m) => m.name!.replace(/^models\//, ''))
    .filter(
      (id) =>
        id.includes('gemini') &&
        !/embedding|imagen|veo|tts|audio|live|aqa|robotics|computer-use|image/i.test(id)
    );

  // Rank: prefer non-retired flash models (latest / higher version numbers first)
  models.sort((a, b) => {
    const score = (id: string) => {
      let s = 0;
      if (id === 'gemini-flash-latest') s += 1000;
      if (id.includes('flash')) s += 200;
      if (id.includes('2.5-flash') && !id.includes('lite')) s -= 150;
      if (id.includes('lite')) s += 50;
      const ver = id.match(/gemini-(\d+(?:\.\d+)?)/);
      if (ver) s += parseFloat(ver[1]) * 30;
      return s;
    };
    return score(b) - score(a);
  });

  return models;
}

async function callGeminiOnce(
  model: string,
  apiKey: string,
  prompt: string
): Promise<{ ok: true; text: string } | { ok: false; status: number; errText: string }> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.4,
        responseMimeType: 'application/json',
      },
    }),
  });
  if (!res.ok) {
    return { ok: false, status: res.status, errText: await res.text() };
  }
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    return { ok: false, status: 500, errText: 'Gemini API 返回内容为空' };
  }
  return { ok: true, text };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

function formatFriendlyApiError(providerLabel: string, status: number, errText: string): string {
  if (status === 503) {
    return `${providerLabel} 当前请求量过大暂时繁忙（503），已自动重试并尝试切换备用模型仍未成功，请稍后再试或在设置中切换其他模型`;
  }
  if (status === 429) {
    return `${providerLabel} 触发频率或配额限制（429），请稍等片刻再试或更换模型`;
  }
  if (status === 401 || status === 403) {
    return `${providerLabel} API Key 无效或无权限（${status}），请在右上角设置中检查 API Key`;
  }
  if (status === 404) {
    return `${providerLabel} 所选模型不可用或已下线（404），请在设置中刷新并选择可用模型`;
  }
  try {
    const parsed = JSON.parse(errText) as { error?: { message?: string } };
    if (parsed.error?.message) {
      return `${providerLabel} 请求失败 (${status}): ${parsed.error.message.slice(0, 160)}`;
    }
  } catch {
    // Not JSON
  }
  return `${providerLabel} 请求失败 (${status}): ${errText.slice(0, 160)}`;
}

async function callLLM(
  prompt: string,
  settings: AppSettings,
  systemPrompt = '你是一个严谨且温柔的费曼学习法 AI 听众，始终严格按要求输出合法 JSON。'
): Promise<string> {
  if (!settings.apiKey.trim()) {
    throw new Error('未配置 API Key');
  }

  if (settings.provider === 'gemini') {
    const apiKey = settings.apiKey.trim();
    const preferredModel = (settings.model || 'gemini-flash-latest').trim();
    const combinedPrompt = systemPrompt ? `${systemPrompt}\n\n${prompt}` : prompt;
    let lastResult = await callGeminiOnce(preferredModel, apiKey, combinedPrompt);
    if (lastResult.ok) return lastResult.text;

    // 1. Brief retry on the same model for transient spikes (503 high demand / 429 / 5xx)
    if (isTransientStatus(lastResult.status)) {
      await sleep(800);
      lastResult = await callGeminiOnce(preferredModel, apiKey, combinedPrompt);
      if (lastResult.ok) return lastResult.text;
    }

    // 2. Auto-recover from 404 (retired model) or 503/429/5xx (overloaded model) by trying fallback models
    if (lastResult.status === 404 || isTransientStatus(lastResult.status)) {
      const candidates: string[] = [];
      const addCandidate = (m: string) => {
        if (m && m !== preferredModel && !candidates.includes(m)) {
          candidates.push(m);
        }
      };

      try {
        const discovered = await fetchAvailableGeminiModels(apiKey);
        for (const m of discovered) {
          addCandidate(m);
        }
      } catch {
        // Ignore discovery errors and try curated fallback candidates
      }

      for (const fallback of [
        'gemini-flash-latest',
        'gemini-2.5-flash-lite',
        'gemini-2.0-flash',
        'gemini-2.0-flash-lite',
      ]) {
        addCandidate(fallback);
      }

      for (const fallbackModel of candidates.slice(0, 4)) {
        const retry = await callGeminiOnce(fallbackModel, apiKey, combinedPrompt);
        if (retry.ok) return retry.text;
        lastResult = retry;
      }
    }

    throw new Error(formatFriendlyApiError('Gemini API', lastResult.status, lastResult.errText));
  }

  // DeepSeek or OpenAI-compatible (OpenAI, DeepSeek, Moonshot, Qwen, Ollama, etc.)
  const isDeepSeek = settings.provider === 'deepseek';
  const defaultBase = isDeepSeek ? 'https://api.deepseek.com/v1' : 'https://api.openai.com/v1';
  const defaultModel = isDeepSeek ? 'deepseek-flash' : 'gpt-4o-mini';
  const base = (settings.baseUrl || defaultBase).replace(/\/+$/, '');
  const modelName = (settings.model || defaultModel).trim();
  const isReasoner = modelName.includes('reasoner');

  const payload: Record<string, unknown> = {
    model: modelName,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: prompt },
    ],
  };
  if (!isReasoner) {
    payload.temperature = 0.4;
  }

  const doOpenAIRequest = () =>
    fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.apiKey.trim()}`,
      },
      body: JSON.stringify(payload),
    });

  let res = await doOpenAIRequest();
  if (!res.ok && isTransientStatus(res.status)) {
    await sleep(800);
    res = await doOpenAIRequest();
  }
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(formatFriendlyApiError(isDeepSeek ? 'DeepSeek API' : 'LLM API', res.status, errText));
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error(`${isDeepSeek ? 'DeepSeek' : 'LLM'} API 返回内容为空`);
  return text;
}

/**
 * Unified evaluator: uses configured LLM when available, and gracefully falls back
 * to the local semantic evaluator if in local mode or if the API call fails.
 */
export async function evaluateExplanation(
  question: Question,
  userExplanation: string,
  previousTurns: DialogueTurn[],
  settings: AppSettings
): Promise<{ feedback: FeedbackResult; warning?: string }> {
  if (settings.provider === 'local' || !settings.apiKey.trim()) {
    return {
      feedback: evaluateLocally(question, userExplanation, previousTurns, settings.strictness),
    };
  }

  try {
    const prompt = buildEvaluationPrompt(question, userExplanation, previousTurns, settings.strictness);
    const raw = await callLLM(prompt, settings);
    const parsed = extractJsonObject(raw);

    const rawAssessments = Array.isArray(parsed.pointAssessments) ? parsed.pointAssessments : [];
    const pointAssessments: KeyPointAssessment[] = question.keyPoints.map((kp) => {
      const found = rawAssessments.find(
        (a: Record<string, unknown>) => a.pointId === kp.id || a.label === kp.label
      ) as Record<string, unknown> | undefined;
      const status =
        found?.status === 'mastered' || found?.status === 'partial' || found?.status === 'missed'
          ? found.status
          : 'partial';
      return {
        pointId: kp.id,
        label: kp.label,
        status,
        comment: typeof found?.comment === 'string' && found.comment ? found.comment : kp.explanation,
      };
    });

    const toNum = (v: unknown, fallback: number) =>
      typeof v === 'number' && !Number.isNaN(v) ? Math.max(0, Math.min(100, Math.round(v))) : fallback;

    const feedback: FeedbackResult = {
      score: toNum(parsed.score, 75),
      accuracyScore: toNum(parsed.accuracyScore, 75),
      completenessScore: toNum(parsed.completenessScore, 75),
      clarityScore: toNum(parsed.clarityScore, 75),
      praise: typeof parsed.praise === 'string' && parsed.praise ? parsed.praise : '喵~ 听你讲完收获满满！',
      summary: typeof parsed.summary === 'string' && parsed.summary ? parsed.summary : '已完成评估，请查看各要点详情。',
      pointAssessments,
      followUpQuestion:
        typeof parsed.followUpQuestion === 'string' && parsed.followUpQuestion.trim()
          ? parsed.followUpQuestion.trim()
          : undefined,
      suggestions: Array.isArray(parsed.suggestions)
        ? parsed.suggestions.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        : [],
      engine: 'ai',
    };

    return { feedback };
  } catch (err) {
    const fallback = evaluateLocally(question, userExplanation, previousTurns, settings.strictness);
    const msg = err instanceof Error ? err.message : '未知错误';
    return {
      feedback: fallback,
      warning: `AI 接口调用失败，已自动切换为本地智能评估（原因：${msg}）`,
    };
  }
}

/**
 * Generates structured Feynman teach-back questions from user notes or topic using AI,
 * or creates a clean template question if in local mode.
 */
export async function generateQuestionsFromNotes(
  topicOrNotes: string,
  count: number,
  settings: AppSettings
): Promise<Question[]> {
  if (settings.provider === 'local' || !settings.apiKey.trim()) {
    const snippets = topicOrNotes
      .split(/[\n。；;]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 6)
      .slice(0, Math.max(1, count));

    const bases = snippets.length > 0 ? snippets : [topicOrNotes.trim() || '自定义核心知识点'];
    return bases.map((line, idx) => ({
      id: `custom-${Date.now()}-${idx}`,
      title: `请用自己的话讲透：${line.slice(0, 32)}${line.length > 32 ? '…' : ''}`,
      prompt: `请假装向一位初学者解释下面这段内容的核心原理，并举一个贴近生活的例子：\n「${line}」`,
      difficulty: 'medium',
      tags: ['自定义笔记'],
      hint: '先说结论，再讲为什么，最后举一个具体例子。',
      keyPoints: [
        {
          id: `custom-kp-${Date.now()}-${idx}-1`,
          label: '核心概念与定义',
          explanation: `能够用通俗准确的语言复述「${line.slice(0, 40)}」的核心含义。`,
          keywords: line
            .replace(/[^\u4e00-\u9fa5a-zA-Z0-9]+/g, ' ')
            .split(' ')
            .filter((w) => w.length >= 2)
            .slice(0, 6),
        },
        {
          id: `custom-kp-${Date.now()}-${idx}-2`,
          label: '内在因果逻辑或推导',
          explanation: '解释为什么会这样，而不是只背诵结论。',
          keywords: ['因为', '所以', '原因', '导致', '本质', '条件'],
        },
        {
          id: `custom-kp-${Date.now()}-${idx}-3`,
          label: '举例或实际应用场景',
          explanation: '给出一个生活类比或具体题型中的应用方式。',
          keywords: ['比如', '例子', '就像', '应用', '场景', '例如'],
        },
      ],
      modelAnswer: line,
      analogy: '试着把它类比成你日常生活中最熟悉的一件事物！',
    }));
  }

  const prompt = `请根据用户提供的主题或复习笔记，生成 ${count} 道适合“费曼讲题法（用户口头向你讲解）”的高质量概念理解题。
用户输入：
${topicOrNotes}

严格输出 JSON 对象：
{
  "questions": [
    {
      "title": "简短清晰的问题标题",
      "prompt": "给学习者的讲题情境引导（要求对方用通俗的话讲给你听）",
      "difficulty": "easy | medium | hard",
      "tags": ["标签1", "标签2"],
      "hint": "卡壳时的温和提示",
      "keyPoints": [
        {
          "label": "核心要点标题",
          "explanation": "清晰易懂的费曼讲解",
          "keywords": ["关键词1", "关键词2", "关键词3"],
          "pitfall": "常见误区或易错点"
        }
      ],
      "modelAnswer": "精炼的标准口语示范讲解",
      "analogy": "一个生动的日常类比"
    }
  ]
}`;

  const raw = await callLLM(prompt, settings);
  const parsed = extractJsonObject(raw);
  const list = Array.isArray(parsed.questions) ? parsed.questions : [];
  const now = Date.now();

  return list.map((q: Record<string, unknown>, idx: number) => ({
    id: `ai-q-${now}-${idx}`,
    title: typeof q.title === 'string' ? q.title : `知识点讲解题 ${idx + 1}`,
    prompt: typeof q.prompt === 'string' ? q.prompt : '请用自己的话讲清楚这个概念。',
    difficulty: q.difficulty === 'easy' || q.difficulty === 'hard' ? q.difficulty : 'medium',
    tags: Array.isArray(q.tags) ? q.tags.filter((t): t is string => typeof t === 'string') : ['AI出题'],
    hint: typeof q.hint === 'string' ? q.hint : undefined,
    keyPoints: Array.isArray(q.keyPoints)
      ? q.keyPoints.map((kp: Record<string, unknown>, kIdx: number) => ({
          id: `ai-kp-${now}-${idx}-${kIdx}`,
          label: typeof kp.label === 'string' ? kp.label : `要点 ${kIdx + 1}`,
          explanation: typeof kp.explanation === 'string' ? kp.explanation : '',
          keywords: Array.isArray(kp.keywords)
            ? kp.keywords.filter((w): w is string => typeof w === 'string')
            : [],
          pitfall: typeof kp.pitfall === 'string' ? kp.pitfall : undefined,
        }))
      : [],
    modelAnswer: typeof q.modelAnswer === 'string' ? q.modelAnswer : '',
    analogy: typeof q.analogy === 'string' ? q.analogy : undefined,
  }));
}

export interface DynamicsChapterOption {
  id: string;
  label: string;
  focus: string;
}

export const DYNAMICS_CHAPTERS: DynamicsChapterOption[] = [
  { id: 'random', label: '全篇随机（第9–17章）', focus: '从理论力学动力学第9章至第17章中任选一个期末高频压轴考点出综合大题' },
  { id: 'ch9', label: '第9章 质点动力学 / 非惯性系', focus: '自然轴系变力积分，或转动非惯性系中的牵连惯性力与科氏惯性力' },
  { id: 'ch10', label: '第10章 动量与质心运动定理', focus: '无水平外力多体系统的质心运动守恒位移，或偏心旋转机械的支座动反力与跳离临界条件' },
  { id: 'ch11', label: '第11章 动量矩与刚体平面运动', focus: '平行移轴定理、刚体定轴转动铰链反力、或粗糙斜面/平面纯滚动与临界打滑条件' },
  { id: 'ch12', label: '第12章 动能定理与综合大题', focus: '滚轮+滑轮+重物多刚体单自由度系统：用动能定理求速度、功率方程求导求加速度、再隔离求摩擦力/内力' },
  { id: 'ch13', label: '第13章 碰撞与碰撞中心', focus: '刚体定轴转动或平面运动碰撞：动量矩守恒、恢复因数、铰链碰撞冲量与碰撞中心计算' },
  { id: 'ch14', label: '第14章 达朗贝尔原理（动静法）', focus: '剪断绳/杆瞬时加速度与内力、双杆/多体动静法、动静法+动能定理联立、或定轴转动轴承动约束力' },
  { id: 'ch15', label: '第15章 虚位移原理与稳定性', focus: '多杆机构用虚位移原理求静平衡力/内力，或带弹簧重力系统的势能驻值与平衡稳定性临界刚度' },
  { id: 'ch16', label: '第16章 拉格朗日方程与初积分', focus: '两自由度完整系统（如小车单摆、楔块滑块/滚轮、双摆）建立拉格朗日方程、非有势广义力及循环/能量初积分' },
  { id: 'ch17', label: '第17章 线性振动与两自由度', focus: '单自由度微幅自由振动固有频率与临界阻尼、隔振条件、或两自由度无阻尼自由振动主频率/主振型/动力吸振器' },
];

function sanitizeSvg(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  const start = trimmed.indexOf('<svg');
  const end = trimmed.lastIndexOf('</svg>');
  if (start === -1 || end === -1 || end <= start) return undefined;
  let svg = trimmed.slice(start, end + 6);
  // Strip any script tags or inline event handlers for safety
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, '')
    .replace(/javascript:/gi, '');
  return svg;
}

/**
 * Dynamically generates a brand-new, exam-grade comprehensive problem for ANY
 * course deck (loaded from decks/*.json or custom decks) via the configured LLM.
 */
export async function generateComprehensiveProblem(
  deck: Deck,
  chapterId: string,
  difficulty: 'medium' | 'hard',
  settings: AppSettings
): Promise<Question> {
  if (settings.provider === 'local' || !settings.apiKey.trim()) {
    throw new Error('请先在右上角「设置」中配置 Google Gemini 或 OpenAI 兼容 API Key，再使用 AI 现出大题功能！');
  }

  const chapters =
    deck.chapters && deck.chapters.length > 0
      ? deck.chapters
      : [
          {
            id: 'random',
            label: '全课程核心考点随机',
            focus: `围绕「${deck.title}（${deck.category}）」的核心知识点与期末高频题型出综合大题`,
          },
        ];
  const chapter = chapters.find((c) => c.id === chapterId) ?? chapters[0];

  const existingTitles = deck.questions
    .slice(0, 12)
    .map((q, i) => `${i + 1}. ${q.title}`)
    .join('\n');

  const diffText =
    difficulty === 'hard'
      ? '期末压轴/拔高综合难度（多知识点耦合、多步骤推导或综合计算）'
      : '大学期末考试标准综合大题难度（2~3 个小问，有明确计算、推导或综合分析目标）';

  const subjectContext = deck.subjectGuide
    ? deck.subjectGuide
    : `学科：${deck.category}；题库：${deck.title}；简介：${deck.description}`;

  const subject = getSubjectProfileForDeck(deck);

  const diagramInstruction =
    subject.kind === 'electrical'
      ? `4. **使用结构化电路/相量图描述（\`circuitSpec\`），严禁手写原始 SVG，严禁画力学图！**：
   - 前端内置了教材级电路与相量图引擎，会根据 \`circuitSpec\` 自动渲染规范电工电路图。
   - \`circuitSpec.topology\` 可选：\`"series_loop"\`（单回路串联）、\`"parallel_branches"\`（多支路并联）、\`"thevenin_equiv"\`（戴维南等效）、\`"phasor_diagram"\`（复平面相量图）、\`"three_phase"\`（三相 Y/Y0/Δ）、\`"transformer"\`（单相变压器）、\`"power_balance"\`（功率平衡）。`
      : subject.kind === 'mechanics'
        ? `4. **使用结构化参数图描述（\`diagramSpec\`），严禁手写原始 SVG 坐标！**：
   - 前端内置了教材级参数化力学绘图引擎，会根据你输出的 \`diagramSpec\` 用精确三角函数自动绘制出无重叠、带真正数学下标（\`<tspan>\`）、斜线地面和标准弹簧的出版级示意图！
   - 从以下 9 种场景中选最匹配题干的一种：
     - \`"wedge_roller"\`：斜面楔块 $M$ + 斜面上纯滚动圆柱/滑块 $m$（支持 \`bodyShape: "cylinder" | "block"\`, \`angleLabel\`, \`motionLabel\`, \`baseMotionLabel\`, \`baseMotionDir: "left" | "right"\`, \`forceLabel\`）
     - \`"cart_roller"\`：平板车 $M$ + 车面滚轮/滑块 $m$ + 水平恒力 $F$
     - \`"pulley_roller_block"\`：滚轮 $m_1$ + 定滑轮 $m_2$ + 悬挂重物 $m_3$（支持 \`surface: "horizontal" | "incline"\`, \`ropeAttach: "top" | "center" | "inner-top"\`, \`steppedHub: true\`, \`angleLabel\`）
     - \`"rod_spring_rope"\`：均质细杆 $AB$ + 弹簧/细绳/铰链（支持 \`leftSupport\`, \`rightSupport: "spring" | "rope" | "hinge" | "cut-rope"\`, \`springLabel\`, \`lengthLabel\`）
     - \`"pendulum_spring"\`：单摆 / 弹簧摆（支持 \`springLabel\`, \`lengthLabel\`, \`angleLabel\`）
     - \`"disk_impact"\`：边缘铰接圆盘 $m_1$ + 水平撞击小球 $m_2$（支持 \`motionLabel: "v_0"\`）
     - \`"concave_roller"\`：固定凹圆弧槽 + 槽内纯滚动圆柱（支持 \`angleLabel: "\\\\theta"\`）
     - \`"scissor_jack"\`：对称菱形剪叉机构 + 压力 $P$ + 水平拉力 $F$
     - \`"spring_mass_damper"\`：单/两自由度弹簧-质量-阻尼振动系统（支持 \`hasDamper\`, \`twoMasses\`, \`springLabel: "k_1"\`, \`secondarySpringLabel: "k_2"\`, \`forceLabel\`）
   - \`diagramSpec\` 中所有符号标签（如 \`"m_1"\`、\`"a_r"\`、\`"\\\\alpha"\`、\`"\\\\theta"\`）严禁写多余的 ↑↓→← 箭头！`
        : `4. 若题目适合配图，可省略 \`diagramSpec\`（不要强行绘制力学图），重点把题目条件与数学公式写清晰。`;

  const diagramSchemaBlock =
    subject.kind === 'electrical'
      ? `  "circuitSpec": {
    "topology": "series_loop | parallel_branches | thevenin_equiv | phasor_diagram | three_phase | transformer | power_balance",
    "title": "简短图题"
  },`
      : subject.kind === 'mechanics'
        ? `  "diagramSpec": {
    "scene": "wedge_roller | cart_roller | pulley_roller_block | rod_spring_rope | pendulum_spring | disk_impact | concave_roller | scissor_jack | spring_mass_damper",
    "primaryLabel": "主物体符号如 M 或 m_1",
    "secondaryLabel": "次物体符号如 m 或 m_2",
    "tertiaryLabel": "第三物体符号如 m_3（选填）",
    "bodyShape": "cylinder | block（选填）",
    "angleLabel": "\\\\alpha 或 \\\\theta（选填）",
    "motionLabel": "如 a_r 或 v_0（选填）",
    "baseMotionLabel": "如 a 或 a_M（选填）",
    "baseMotionDir": "left | right（选填）",
    "forceLabel": "如 F 或 P（选填）",
    "ropeAttach": "top | center（选填）",
    "surface": "horizontal | incline（选填）"
  },`
        : '';

  const prompt = `你是一位经验丰富的大学课程命题教授。请根据下面这门课程的背景，现编一道**全新的、举一反三式的综合大题**，用于“费曼讲题法”训练。

【课程背景】${subjectContext}
【命题章节/范围】${chapter.label} — ${chapter.focus}
【难度要求】${diffText}
${existingTitles ? `【题库中已有的题目（请务必避开原题，做同类型举一反三新变式！）】\n${existingTitles}\n` : ''}
【出题铁律】
1. **严格举一反三、禁止照搬已有原题**：保留核心考点和方法，但更换具体情境、参数、结构或设问角度！
2. 必须是**具体的综合计算/推导/案例分析大题**（含清晰已知条件与 2~3 个小问），推导与最终答案必须 100% 严谨正确。
3. **公式排版规范（杜绝乱码！）**：所有数学公式和物理/专业符号必须用标准 LaTeX \`$...$\` 包裹（例如 \`$U_{ab}$\`、\`$\\frac{U}{R}$\`、\`$\\dot{I}$\`），绝不要使用容易乱码的 Unicode 组合字符。注意在 JSON 字符串中反斜杠必须双写（如 \`\\\\frac{1}{2}\`、\`\\\\theta\`）。
${diagramInstruction}
5. \`keyPoints\` 按解题顺序拆成 **3~4 个关键步骤**，\`modelAnswer\` 给出**完整、具体、清晰的逐步骤标准解答**，方便用户结束讲解或放弃后彻底看懂！

严格输出单个 JSON 对象（不要输出 JSON 以外的多余文字）：
{
  "title": "【章节·题型】简短响亮的题目名称",
  "prompt": "完整的综合大题题干（含已知条件与 2~3 个小问，公式用 $...$）+ 引导学习者按步骤口述的一句话",
  "difficulty": "${difficulty}",
  "tags": ["综合计算", "举一反三", "AI现出大题", "${chapter.label.split(' ')[0]}"],
${diagramSchemaBlock}
  "hint": "卡壳时的破题提示（指出该选什么定理/方法、注意什么关键条件）",
  "keyPoints": [
    {
      "label": "步骤1标题",
      "explanation": "该步骤的详细推导、核心方程（用 $...$）与关键理由",
      "keywords": ["关键词1", "关键词2", "关键词3", "关键词4"],
      "pitfall": "这一步最容易踩的期末考场大坑"
    }
  ],
  "modelAnswer": "完整、具体、清晰的分步标准解答（第一步...第二步...第三步...最终答案，公式用 $...$）",
  "analogy": "一句帮助直觉理解本质的通俗比喻或考场验算技巧"
}`;

  const raw = await callLLM(prompt, settings);
  const parsed = extractJsonObject(raw);
  const now = Date.now();

  const keyPoints = Array.isArray(parsed.keyPoints)
    ? parsed.keyPoints.map((kp: Record<string, unknown>, kIdx: number) => ({
        id: `ai-calc-kp-${now}-${kIdx}`,
        label: typeof kp.label === 'string' ? kp.label : `解题步骤 ${kIdx + 1}`,
        explanation: typeof kp.explanation === 'string' ? kp.explanation : '',
        keywords: Array.isArray(kp.keywords)
          ? kp.keywords.filter((w): w is string => typeof w === 'string')
          : [],
        pitfall: typeof kp.pitfall === 'string' ? kp.pitfall : undefined,
      }))
    : [];

  return {
    id: `ai-calc-${now}`,
    title: typeof parsed.title === 'string' ? parsed.title : `【${chapter.label}】${deck.title} 综合大题`,
    prompt: typeof parsed.prompt === 'string' ? parsed.prompt : '请按步骤口述这道综合大题的解题思路与推导。',
    difficulty: parsed.difficulty === 'easy' || parsed.difficulty === 'hard' ? parsed.difficulty : difficulty,
    tags: Array.isArray(parsed.tags)
      ? parsed.tags.filter((t): t is string => typeof t === 'string')
      : ['综合计算', '举一反三', 'AI现出大题'],
    diagramSvg:
      subject.kind === 'electrical'
        ? parseAndRenderCircuitSpec(parsed.circuitSpec) ?? sanitizeSvg(parsed.diagramSvg)
        : subject.kind === 'mechanics'
          ? parseAndRenderSceneDiagram(parsed.diagramSpec) ?? sanitizeSvg(parsed.diagramSvg)
          : sanitizeSvg(parsed.diagramSvg),
    hint: typeof parsed.hint === 'string' ? parsed.hint : undefined,
    keyPoints:
      keyPoints.length > 0
        ? keyPoints
        : [
            {
              id: `ai-calc-kp-${now}-0`,
              label: '核心方法选择与推导求解',
              explanation: typeof parsed.modelAnswer === 'string' ? parsed.modelAnswer : '写出核心推导过程并求解。',
              keywords: ['方法', '方程', '条件', '结论'],
            },
          ],
    modelAnswer: typeof parsed.modelAnswer === 'string' ? parsed.modelAnswer : '',
    analogy: typeof parsed.analogy === 'string' ? parsed.analogy : undefined,
  };
}

const VALID_SCOPES: AnalysisScope[] = ['system', 'isolated', 'kinematics', 'energy', 'math'];
const VALID_COLORS: ForceColorKind[] = [
  'gravity',
  'normal',
  'tension',
  'friction',
  'inertia',
  'external',
  'motion',
];

/**
 * Generates a rich, step-by-step illustrated walkthrough automatically routed by
 * the detected academic discipline:
 * - Electrical Engineering -> `ELECTRICAL_SOLUTION_SYSTEM_GUIDE` + deterministic `circuitRenderer.ts`
 *   (hard-blocked from ever invoking the mechanics FBD renderer!).
 * - Mechanics -> `MECHANICS_SOLUTION_SYSTEM_GUIDE` + deterministic `fbdRenderer.ts`.
 * - Other subjects -> `GENERAL_SOLUTION_SYSTEM_GUIDE` (never forces mechanics FBDs).
 */
export async function generateDetailedSolution(
  question: Question,
  settings: AppSettings,
  deck?: Pick<Deck, 'title' | 'category'> | null
): Promise<SolutionStep[]> {
  if (settings.provider === 'local' || !settings.apiKey.trim()) {
    throw new Error('请先在右上角「设置」中配置 DeepSeek / Gemini 或 OpenAI 兼容 API Key，再使用 AI 生成分步详解。');
  }

  const subject = getSubjectProfileForDeck(deck, question);

  const systemGuide =
    subject.kind === 'electrical'
      ? ELECTRICAL_SOLUTION_SYSTEM_GUIDE
      : subject.kind === 'mechanics'
        ? MECHANICS_SOLUTION_SYSTEM_GUIDE
        : GENERAL_SOLUTION_SYSTEM_GUIDE;

  const userPrompt =
    subject.kind === 'mechanics'
      ? buildDetailedSolutionUserPrompt(question)
      : `请为下面这道【${subject.name}】题目生成 2~4 步高质量图文联动分步详解：

【题目名称】${question.title}
【题干】${question.prompt}
${question.modelAnswer ? `【参考答案参考】\n${question.modelAnswer}\n` : ''}
${
  subject.kind === 'electrical'
    ? '注意：本题为电工学/电路题目，请为每一步输出最贴合本步分析的 `circuitSpec`（严禁输出 `fbdSpec` 或任何力学图形）。'
    : '注意：请专注本学科逻辑推导，严禁输出任何与本学科无关的力学图。'
}`;

  const raw = await callLLM(userPrompt, settings, systemGuide);
  const parsed = extractJsonObject(raw);
  const rawSteps = Array.isArray(parsed.steps) ? parsed.steps : [];
  if (rawSteps.length === 0) {
    throw new Error('AI 未返回有效的分步详解，请稍后重试。');
  }

  const now = Date.now();
  return rawSteps.map((s: Record<string, unknown>, idx: number): SolutionStep => {
    const scope =
      typeof s.scope === 'string' && VALID_SCOPES.includes(s.scope as AnalysisScope)
        ? (s.scope as AnalysisScope)
        : 'math';

    const forceLegend = Array.isArray(s.forceLegend)
      ? s.forceLegend
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .map((item) => ({
            symbol: typeof item.symbol === 'string' ? item.symbol : '',
            meaning: typeof item.meaning === 'string' ? item.meaning : '',
            color:
              typeof item.color === 'string' && VALID_COLORS.includes(item.color as ForceColorKind)
                ? (item.color as ForceColorKind)
                : 'external',
          }))
          .filter((item) => item.symbol || item.meaning)
      : undefined;

    // Strictly subject-routed diagram compiler: electrical NEVER calls fbdRenderer!
    let compiledSvg: string | undefined;
    if (subject.kind === 'electrical') {
      compiledSvg = parseAndRenderCircuitSpec(s.circuitSpec) ?? sanitizeSvg(s.circuitSvg);
    } else if (subject.kind === 'mechanics') {
      compiledSvg = parseAndRenderFbdSpec(s.fbdSpec) ?? sanitizeSvg(s.fbdSvg);
    } else {
      compiledSvg = sanitizeSvg(s.diagramSvg);
    }

    return {
      id: `ai-step-${now}-${idx}`,
      title: typeof s.title === 'string' && s.title ? s.title : `第 ${idx + 1} 步`,
      scope,
      targetObject: typeof s.targetObject === 'string' && s.targetObject ? s.targetObject : '分析对象',
      intuition: typeof s.intuition === 'string' ? s.intuition : '',
      derivation: typeof s.derivation === 'string' ? s.derivation : '',
      keyEquations: Array.isArray(s.keyEquations)
        ? s.keyEquations.filter((e): e is string => typeof e === 'string' && e.trim().length > 0)
        : undefined,
      forceLegend: forceLegend && forceLegend.length > 0 ? forceLegend : undefined,
      fbdSvg: compiledSvg,
      pitfall: typeof s.pitfall === 'string' && s.pitfall.trim() ? s.pitfall.trim() : undefined,
    };
  });
}

/**
 * Generates structured Feynman teach-back questions directly from uploaded images
 * (photos of textbook pages, handwritten notes, PPT slides, or WeChat screenshots)
 * using Gemini Vision or OpenAI Vision. Automatically reuses the user's saved Gemini
 * key even if DeepSeek is currently selected as the primary text provider!
 */
export async function generateQuestionsFromImages(
  images: Array<{ dataUrl: string; mimeType: string; name: string }>,
  extraNotes: string,
  count: number,
  settings: AppSettings
): Promise<Question[]> {
  if (images.length === 0) {
    throw new Error('请先上传至少一张图片');
  }

  const geminiKey =
    settings.provider === 'gemini'
      ? settings.apiKey.trim()
      : settings.profiles?.gemini?.apiKey?.trim() || '';
  const geminiModel =
    settings.provider === 'gemini'
      ? settings.model || 'gemini-flash-latest'
      : settings.profiles?.gemini?.model || 'gemini-flash-latest';

  const openaiKey =
    settings.provider === 'openai'
      ? settings.apiKey.trim()
      : settings.profiles?.openai?.apiKey?.trim() || '';
  const openaiBase = (
    settings.provider === 'openai'
      ? settings.baseUrl
      : settings.profiles?.openai?.baseUrl || 'https://api.openai.com/v1'
  ).replace(/\/+$/, '');
  const openaiModel =
    settings.provider === 'openai'
      ? settings.model || 'gpt-4o-mini'
      : settings.profiles?.openai?.model || 'gpt-4o-mini';

  const promptText = `你是一位擅长把课本照片、PPT 截图和手写笔记转化为高质量“费曼讲题任务”的大学金牌导师。
请仔细识别图片中的题目、公式、图表或知识点${extraNotes.trim() ? `（用户补充说明：${extraNotes.trim()}）` : ''}，生成 ${count} 道适合学习者口述讲解的题目。

要求：
1. 所有数学/物理公式一律使用标准 LaTeX \`$...$\` 包裹（JSON 中反斜杠双写，如 \`\\\\frac{1}{2}\`、\`\\\\theta\`）。
2. 每道题包含 3 个核心要点（\`keyPoints\`）、完整分步标准解答（\`modelAnswer\`）和易错提醒（\`pitfall\`）。

严格输出单个 JSON 对象：
{
  "questions": [
    {
      "title": "简短清晰的问题标题",
      "prompt": "完整的题目情境与设问（公式用 $...$）",
      "difficulty": "easy | medium | hard",
      "tags": ["图片识题", "标签2"],
      "hint": "卡壳提示",
      "keyPoints": [
        {
          "label": "核心要点标题",
          "explanation": "清晰详细的推导或白话解释",
          "keywords": ["关键词1", "关键词2", "关键词3"],
          "pitfall": "易错点"
        }
      ],
      "modelAnswer": "完整规范的分步解答",
      "analogy": "直觉类比或验算技巧"
    }
  ]
}`;

  let rawText = '';

  if (geminiKey) {
    const parts: Array<Record<string, unknown>> = [{ text: promptText }];
    for (const img of images.slice(0, 6)) {
      const base64 = img.dataUrl.includes(',') ? img.dataUrl.split(',')[1] : img.dataUrl;
      parts.push({
        inlineData: {
          mimeType: img.mimeType || 'image/jpeg',
          data: base64,
        },
      });
    }
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: { temperature: 0.35, responseMimeType: 'application/json' },
      }),
    });
    if (!res.ok) {
      throw new Error(formatFriendlyApiError('Gemini Vision', res.status, await res.text()));
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  } else if (openaiKey) {
    const content: Array<Record<string, unknown>> = [{ type: 'text', text: promptText }];
    for (const img of images.slice(0, 6)) {
      content.push({ type: 'image_url', image_url: { url: img.dataUrl } });
    }
    const res = await fetch(`${openaiBase}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${openaiKey}`,
      },
      body: JSON.stringify({
        model: openaiModel,
        temperature: 0.35,
        messages: [{ role: 'user', content }],
      }),
    });
    if (!res.ok) {
      throw new Error(formatFriendlyApiError('Vision API', res.status, await res.text()));
    }
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    rawText = data.choices?.[0]?.message?.content ?? '';
  } else {
    throw new Error(
      '图片识题需要多模态视觉模型：请在右上角「设置」中为 Google Gemini（或 OpenAI）填入 API Key，之后即使日常切在 DeepSeek 上也能自动调用视觉识题！'
    );
  }

  const parsed = extractJsonObject(rawText);
  const list = Array.isArray(parsed.questions) ? parsed.questions : [];
  if (list.length === 0) {
    throw new Error('未能从图片中识别出有效题目，请确保图片清晰后重试。');
  }
  const now = Date.now();
  return list.map((q: Record<string, unknown>, idx: number) => ({
    id: `ai-img-${now}-${idx}`,
    title: typeof q.title === 'string' ? q.title : `图片识题 ${idx + 1}`,
    prompt: typeof q.prompt === 'string' ? q.prompt : '请用自己的话讲清楚这道题的解法。',
    difficulty: q.difficulty === 'easy' || q.difficulty === 'hard' ? q.difficulty : 'medium',
    tags: Array.isArray(q.tags)
      ? q.tags.filter((t): t is string => typeof t === 'string')
      : ['图片识题'],
    hint: typeof q.hint === 'string' ? q.hint : undefined,
    keyPoints: Array.isArray(q.keyPoints)
      ? q.keyPoints.map((kp: Record<string, unknown>, kIdx: number) => ({
          id: `ai-img-kp-${now}-${idx}-${kIdx}`,
          label: typeof kp.label === 'string' ? kp.label : `要点 ${kIdx + 1}`,
          explanation: typeof kp.explanation === 'string' ? kp.explanation : '',
          keywords: Array.isArray(kp.keywords)
            ? kp.keywords.filter((w): w is string => typeof w === 'string')
            : [],
          pitfall: typeof kp.pitfall === 'string' ? kp.pitfall : undefined,
        }))
      : [],
    modelAnswer: typeof q.modelAnswer === 'string' ? q.modelAnswer : '',
    analogy: typeof q.analogy === 'string' ? q.analogy : undefined,
  }));
}
