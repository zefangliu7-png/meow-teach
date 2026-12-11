import type {
  AppSettings,
  DialogueTurn,
  FeedbackResult,
  KeyPointAssessment,
  PointStatus,
  Question,
  Strictness,
} from '../types';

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

  return `你是一位精通费曼学习法的 AI 听众“猫猫”。学习者正在用口语给你讲题，你需要认真倾听、评估，并给出精准反馈。
${strictnessText}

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

function extractJsonObject(raw: string): Record<string, unknown> {
  const cleaned = raw.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('AI 响应中未找到有效 JSON');
  }
  return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
}

async function callLLM(prompt: string, settings: AppSettings): Promise<string> {
  if (!settings.apiKey.trim()) {
    throw new Error('未配置 API Key');
  }

  if (settings.provider === 'gemini') {
    const model = settings.model || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(settings.apiKey.trim())}`;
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
      const errText = await res.text();
      throw new Error(`Gemini API 请求失败 (${res.status}): ${errText.slice(0, 160)}`);
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Gemini API 返回内容为空');
    return text;
  }

  // OpenAI-compatible (OpenAI, DeepSeek, Moonshot, Qwen, Ollama, etc.)
  const base = (settings.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: settings.model || 'gpt-4o-mini',
      temperature: 0.4,
      messages: [
        { role: 'system', content: '你是一个严谨且温柔的费曼学习法 AI 听众，始终严格按要求输出合法 JSON。' },
        { role: 'user', content: prompt },
      ],
    }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`LLM API 请求失败 (${res.status}): ${errText.slice(0, 160)}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error('LLM API 返回内容为空');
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
