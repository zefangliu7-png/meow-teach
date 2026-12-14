import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DECKS } from '../src/data/defaultDecks';
import {
  evaluateExplanation,
  evaluateLocally,
  extractJsonObject,
  generateQuestionsFromImages,
  generateQuestionsFromNotes,
} from '../src/services/evaluator';
import { DEFAULT_SETTINGS } from '../src/services/storage';
import { compressSolutionImage } from '../src/services/imageUpload';
import type { AppSettings, SolutionPhoto } from '../src/types';

describe('evaluateLocally', () => {
  const sampleQuestion = DEFAULT_DECKS[0].questions[0];

  it('rewards explaining the reasoning over listing the same keywords', () => {
    const keywords = sampleQuestion.keyPoints.map(kp => kp.keywords.slice(0, 3).join('、')).join('；');
    const bare = evaluateLocally(sampleQuestion, keywords, []);
    const reasoned = evaluateLocally(sampleQuestion,
      `首先明确研究对象和方向，因为题设满足使用这个方法的前提，所以可以逐步推出：${keywords}。`, []);

    expect(reasoned.persuasionScore).toBeGreaterThan(bare.persuasionScore!);
    expect(reasoned.persuasionScore).toBeGreaterThanOrEqual(80);
    expect(reasoned.persuasionScore).toBeLessThanOrEqual(100);
    expect(reasoned.persuasionVerdict).toBe('convincing');
    expect(reasoned.persuasionComment).toMatch(/我/);
    expect(bare.persuasionScore).toBeGreaterThanOrEqual(0);
    expect(bare.persuasionScore).toBeLessThanOrEqual(60);
    expect(bare.score).toBeLessThan(80);
    expect(evaluateLocally(sampleQuestion, '答案是 42', []).persuasionVerdict).toBe('unconvincing');
  });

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

describe('compressSolutionImage', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('uses the image extension and keeps the original bytes without canvas support', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const photo = await compressSolutionImage(new File(['abc'], '解答.JPG'));
    expect(photo).toMatchObject({
      name: '解答.JPG', mimeType: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,YWJj', size: 3,
    });
    expect(photo.id).toBeTruthy();
  });

  it('rejects non-images and enforces the upload limit even without canvas', async () => {
    await expect(compressSolutionImage(new File(['abc'], '解答.txt'))).rejects.toThrow('图片');
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const large = new File([new Uint8Array(4 * 1024 * 1024)], '解答.png', { type: 'image/png' });
    await expect(compressSolutionImage(large)).rejects.toThrow('图片过大，请裁切或重新拍摄清晰的解答过程');
  });
});

describe('evaluateExplanation solution photos', () => {
  const question = DEFAULT_DECKS[0].questions[0];
  const photo: SolutionPhoto = {
    id: 'p1', name: '解答.jpg', dataUrl: 'data:image/jpeg;base64,YWJj', mimeType: 'image/jpeg', size: 3,
  };
  const gemini: AppSettings = {
    ...DEFAULT_SETTINGS, provider: 'gemini', configured: ['gemini'], model: 'gemini-flash-latest',
  };
  const openai: AppSettings = {
    ...DEFAULT_SETTINGS, provider: 'openai', configured: ['openai'], model: 'gpt-4o-mini',
  };
  const grading = {
    score: 95, accuracyScore: 94, completenessScore: 90, clarityScore: 80,
    persuasionScore: 60, persuasionVerdict: 'needs_bridge',
    persuasionComment: '我看懂了计算，但不知道为什么要选这个参考方向。',
  };
  const completion = (feedback: unknown) => Response.json({
    choices: [{ message: { content: JSON.stringify(feedback) } }],
  });

  afterEach(() => { vi.restoreAllMocks(); });

  it.each(['local', 'deepseek', 'gemini', 'openai', 'qwen', 'siliconflow'] as const)(
    'rejects %s when unsupported or not configured before making any request',
    async provider => {
      const request = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected request'));
      await expect(evaluateExplanation(question, '补充说明', [], {
        ...DEFAULT_SETTINGS, provider, configured: ['deepseek'],
      }, [photo])).rejects.toThrow('通义千问、硅基流动、Gemini 或 OpenAI');
      expect(request).not.toHaveBeenCalled();
    }
  );

  it('sends up to three Gemini inline images even after a 404 model fallback', async () => {
    const request = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('', { status: 404 }))
      .mockResolvedValueOnce(Response.json({ models: [] }))
      .mockResolvedValue(Response.json({
        candidates: [{ content: { parts: [{ text: JSON.stringify(grading) }] } }],
      }));
    const result = await evaluateExplanation(question, '', [], gemini, [photo, photo, photo, photo]);
    for (const index of [0, 2]) {
      const parts = JSON.parse(String(request.mock.calls[index][1]?.body)).contents[0].parts;
      expect(parts).toHaveLength(4);
      expect(parts[0].text).toContain('能否说服他人');
      expect(parts[1]).toEqual({ inlineData: { mimeType: 'image/jpeg', data: 'YWJj' } });
    }
    expect(result.feedback).toMatchObject({
      engine: 'ai', persuasionScore: 60, persuasionVerdict: 'needs_bridge',
      persuasionComment: grading.persuasionComment,
    });
    expect(result.feedback.score).toBeLessThan(80);
  });

  it.each(['qwen','siliconflow'] as const)('grades and extracts questions from images with %s',async provider=>{
    const settings = {...DEFAULT_SETTINGS,provider,configured:[provider],model:DEFAULT_SETTINGS.profiles![provider]!.model};
    const request = vi.spyOn(globalThis,'fetch')
      .mockResolvedValueOnce(new Response(null,{status:502}))
      .mockResolvedValueOnce(completion(grading))
      .mockResolvedValueOnce(completion({questions:[{title:'例题'}]}));
    const {feedback} = await evaluateExplanation(question,'列出方程',[],settings,[photo]);
    expect(feedback).toMatchObject({engine:'ai',persuasionScore:60,persuasionVerdict:'needs_bridge',
      persuasionComment:grading.persuasionComment});
    const questions = await generateQuestionsFromImages([photo],'',1,settings);
    expect(questions[0].title).toBe('例题');
    expect(request).toHaveBeenCalledTimes(3);
    for (const [path,init] of request.mock.calls) {
      expect(path).toBe('/api/ai/'+provider+'/chat');
      const body = JSON.parse(String(init?.body));
      expect(body.model).toBe(settings.model);
      expect(body.messages.at(-1).content[1]).toEqual({type:'image_url',image_url:{url:photo.dataUrl}});
    }
  });

  it.each([400,422])('suggests vision presets on image rejection (%i)',async status=>{
    vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response(null,{status}));
    await expect(evaluateExplanation(question,'',[],{
      ...DEFAULT_SETTINGS,provider:'qwen',configured:['qwen'],model:'qwen-plus',
    },[photo])).rejects.toThrow('qwen-vl-max 或 Qwen/Qwen2.5-VL-72B-Instruct');
  });

  it('sends OpenAI text and image_url together and reads the listener feedback', async () => {
    const request = vi.spyOn(globalThis, 'fetch').mockResolvedValue(completion(grading));
    const result = await evaluateExplanation(question, '先隔离圆轮', [], openai, [photo]);
    const messages = JSON.parse(String(request.mock.calls[0][1]?.body)).messages;
    expect(messages[1]).toEqual({ role: 'user', content: [
      { type: 'text', text: expect.stringContaining('先隔离圆轮') },
      { type: 'image_url', image_url: { url: photo.dataUrl } },
    ] });
    expect(result.feedback).toMatchObject({
      engine: 'ai', persuasionScore: 60, persuasionVerdict: 'needs_bridge',
      persuasionComment: grading.persuasionComment,
    });
  });

  it('preserves rate limits and refuses to grade invalid photo responses locally', async () => {
    const request = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({}, { status: 429 }))
      .mockResolvedValueOnce(completion({}))
      .mockResolvedValue(Response.json({}, { status: 429 }));
    await expect(evaluateExplanation(question, '', [], openai, [photo])).rejects.toThrow('429');
    await expect(evaluateExplanation(question, '说明', [], openai, [photo])).rejects.toThrow('有效评分');
    const textOnly = await evaluateExplanation(question, '纯文字', [], openai);
    expect(textOnly.feedback.engine).toBe('local');
    expect(textOnly.warning).toContain('429');
    expect(request).toHaveBeenCalledTimes(3);
  });

  it('normalizes malformed persuasion fields and keeps zero as a valid score', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(completion({
      ...grading, persuasionScore: '0', persuasionVerdict: 'convincing', persuasionComment: '  ',
    }));
    const { feedback } = await evaluateExplanation(question, '', [], openai, [photo]);
    expect(feedback.persuasionScore).toBe(0);
    expect(feedback.persuasionVerdict).toBe('unconvincing');
    expect(feedback.persuasionComment).toMatch(/我/);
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
    expect(res.feedback.persuasionScore).toBe(89);
    expect(res.feedback.persuasionVerdict).toBe('convincing');
    expect(res.feedback.persuasionComment).toBeTruthy();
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
