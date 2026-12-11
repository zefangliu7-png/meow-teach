import { describe, expect, it } from 'vitest';
import { DEFAULT_DECKS } from '../src/data/defaultDecks';
import { evaluateLocally, generateQuestionsFromNotes } from '../src/services/evaluator';
import { DEFAULT_SETTINGS } from '../src/services/storage';

describe('evaluateLocally', () => {
  const mechQuestion = DEFAULT_DECKS[0].questions[0];

  it('scores a thorough explanation highly and marks key points mastered', () => {
    const goodAnswer =
      '因为拉格朗日方程使用独立广义坐标消除了几何约束方程，所以自由度降低了。另外理想约束力（比如支持力和绳子拉力）在虚位移上不做功，自动从方程里消去，不需要显式求解。而且拉格朗日量 L=T-V 是标量，只需要算动能和势能的偏导，比牛顿力学的矢量受力分析简单很多。';

    const result = evaluateLocally(mechQuestion, goodAnswer, [], 'standard');

    expect(result.engine).toBe('local');
    expect(result.score).toBeGreaterThanOrEqual(80);
    expect(result.pointAssessments.filter((p) => p.status === 'mastered').length).toBe(3);
    expect(result.followUpQuestion).toBeUndefined();
  });

  it('detects missing key points and generates a Socratic follow-up question', () => {
    const partialAnswer = '因为拉格朗日方程用了广义坐标，自由度更少。';

    const result = evaluateLocally(mechQuestion, partialAnswer, [], 'standard');

    expect(result.score).toBeLessThan(80);
    expect(result.pointAssessments.some((p) => p.status === 'missed')).toBe(true);
    expect(result.followUpQuestion).toBeTruthy();
  });

  it('aggregates previous turns when user replies to a follow-up', () => {
    const firstTurn = {
      role: 'user' as const,
      content: '它用了广义坐标来消除约束方程，降低自由度。',
      timestamp: Date.now(),
    };
    const followUpReply =
      '另外因为理想约束反力（支持力、拉力）在虚位移上不做功所以消去了，而且 L=T-V 是标量能量，比矢量受力分析更方便。';

    const result = evaluateLocally(mechQuestion, followUpReply, [firstTurn], 'standard');

    expect(result.score).toBeGreaterThanOrEqual(80);
    expect(result.pointAssessments.every((p) => p.status === 'mastered')).toBe(true);
  });
});

describe('generateQuestionsFromNotes (local mode)', () => {
  it('splits pasted notes into structured teach-back questions', async () => {
    const notes = '达朗贝尔原理通过引入惯性力将动力学问题转化为静力学平衡。\n虚位移是约束允许的无限小假想位移。';
    const questions = await generateQuestionsFromNotes(notes, 2, DEFAULT_SETTINGS);

    expect(questions).toHaveLength(2);
    expect(questions[0].keyPoints.length).toBeGreaterThanOrEqual(2);
    expect(questions[0].prompt).toContain('达朗贝尔原理');
  });
});
