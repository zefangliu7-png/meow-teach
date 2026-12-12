import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DECKS } from '../src/data/defaultDecks';
import {
  evaluateExplanation,
  evaluateLocally,
  extractJsonObject,
  generateQuestionsFromNotes,
} from '../src/services/evaluator';
import { DEFAULT_SETTINGS } from '../src/services/storage';

describe('evaluateLocally', () => {
  const sampleQuestion = DEFAULT_DECKS[0].questions[0];

  it('scores a thorough explanation highly and marks key points mastered', () => {
    const goodAnswer = sampleQuestion.keyPoints
      .map((kp) => `因为${kp.keywords.slice(0, 3).join('、')}，所以${kp.label}`)
      .join('；');

    const result = evaluateLocally(sampleQuestion, goodAnswer, [], 'standard');

    expect(result.engine).toBe('local');
    expect(result.score).toBeGreaterThanOrEqual(80);
    expect(result.pointAssessments.filter((p) => p.status === 'mastered').length).toBe(
      sampleQuestion.keyPoints.length
    );
    expect(result.followUpQuestion).toBeUndefined();
  });

  it('detects missing key points and generates a Socratic follow-up question', () => {
    const partialAnswer = `因为${sampleQuestion.keyPoints[0].keywords.slice(0, 2).join('和')}。`;

    const result = evaluateLocally(sampleQuestion, partialAnswer, [], 'standard');

    expect(result.score).toBeLessThan(80);
    expect(result.pointAssessments.some((p) => p.status === 'missed')).toBe(true);
    expect(result.followUpQuestion).toBeTruthy();
  });

  it('aggregates previous turns when user replies to a follow-up', () => {
    const firstTurn = {
      role: 'user' as const,
      content: `因为${sampleQuestion.keyPoints[0].keywords.slice(0, 3).join('、')}。`,
      timestamp: Date.now(),
    };
    const followUpReply = sampleQuestion.keyPoints
      .slice(1)
      .map((kp) => `因此${kp.keywords.slice(0, 3).join('、')}，所以${kp.label}`)
      .join('；');

    const result = evaluateLocally(sampleQuestion, followUpReply, [firstTurn], 'standard');

    expect(result.score).toBeGreaterThanOrEqual(80);
    expect(result.pointAssessments.every((p) => p.status === 'mastered')).toBe(true);
  });
});

describe('generateQuestionsFromNotes (local mode)', () => {
  it('splits pasted notes into structured teach-back questions', async () => {
    const notes = '达朗贝尔原理通过引入惯性力将动力学问题转化为静力学平衡。\n虚位移是约束允许的无限小假想位移。';
    const questions = await generateQuestionsFromNotes(notes, 2, {
      ...DEFAULT_SETTINGS,
      provider: 'local',
      configured: [],
    });

    expect(questions).toHaveLength(2);
    expect(questions[0].keyPoints.length).toBeGreaterThanOrEqual(2);
    expect(questions[0].prompt).toContain('达朗贝尔原理');
  });
});

describe('evaluateExplanation Gemini 503 resilience', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('auto-falls back to another Gemini model when primary model returns 503 high demand', async () => {
    const mechQuestion = DEFAULT_DECKS[0].questions[0];
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/ai/gemini/models') {
        return new Response(
          JSON.stringify({
            models: [
              { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
              { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('gemini-2.5-flash:generateContent')) {
        return new Response(
          JSON.stringify({
            error: { code: 503, message: 'This model is currently experiencing high demand.', status: 'UNAVAILABLE' },
          }),
          { status: 503 }
        );
      }
      if (url.includes('gemini-2.5-flash-lite:generateContent')) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        score: 88,
                        accuracyScore: 90,
                        completenessScore: 85,
                        clarityScore: 88,
                        praise: '讲得非常清楚喵！',
                        summary: '核心概念抓得很准。',
                        pointAssessments: mechQuestion.keyPoints.map((kp) => ({
                          pointId: kp.id,
                          label: kp.label,
                          status: 'mastered',
                          comment: '到位！',
                        })),
                        followUpQuestion: '',
                        suggestions: ['继续保持'],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response('Not found', { status: 404 });
    });

    vi.stubGlobal('fetch', mockFetch);

    const res = await evaluateExplanation(mechQuestion, '广义坐标消除了约束', [], {
      ...DEFAULT_SETTINGS,
      provider: 'gemini',
      configured: ['gemini'],
      model: 'gemini-2.5-flash',
    });

    expect(res.warning).toBeUndefined();
    expect(res.feedback.engine).toBe('ai');
    expect(res.feedback.score).toBe(88);
  });
});

describe('extractJsonObject LaTeX escape resilience', () => {
  it('parses JSON containing unescaped LaTeX commands without throwing or corrupting \\frac/\\theta', () => {
    const raw = `{
      "score": 85,
      "summary": "你正确写出了 $a_C = \\alpha R$ 和 $\\frac{1}{2}mR^2$，\\n但还漏了 $\\theta$ 的二阶导数 $\\ddot{\\theta}$ 和 $\\sin\\theta$。",
      "praise": "很棒喵！"
    }`.replace(/\\\\/g, '\\'); // simulate single-escaped LaTeX from LLM

    const parsed = extractJsonObject(raw);
    expect(parsed.score).toBe(85);
    expect(parsed.summary).toContain('$a_C = \\alpha R$');
    expect(parsed.summary).toContain('$\\frac{1}{2}mR^2$');
    expect(parsed.summary).toContain('$\\theta$');
    expect(parsed.summary).toContain('$\\ddot{\\theta}$');
    expect(parsed.summary).toContain('$\\sin\\theta$');
    expect(parsed.summary).toContain('\n');
  });
});

// Exercise the existing desktop API fixtures, independently of browser login.
vi.hoisted(() => {
  vi.stubEnv('PROD',true);
  vi.stubGlobal('location',new URL('http://localhost:5173'));
});
