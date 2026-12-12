import { describe, expect, it } from 'vitest';
import { detectSubjectProfile, getSubjectProfileForDeck } from '../src/services/subjectProfile';

describe('subjectProfile auto-detection', () => {
  it('detects electrical engineering decks and returns circuit/phasor UI copy', () => {
    const profile = getSubjectProfileForDeck({
      title: '电工技术（上册）期末核心复习大题库（第1、2、4、5、6章）',
      category: '电工技术 · 期末复习',
    });
    expect(profile.kind).toBe('electrical');
    expect(profile.walkthroughTitle).toBe('图文联动 · 分步电路详解');
    expect(profile.regenerateBtn).toBe('AI 重绘电路 / 相量图');
    expect(profile.scopeLabels.system).toBe('全电路分析');
    expect(profile.scopeLabels.isolated).toBe('局部 / 等效分析');
    expect(profile.legendHeading).toBe('本步电学量 / 相量图例');
  });

  it('detects theoretical mechanics decks and preserves FBD terminology', () => {
    const profile = getSubjectProfileForDeck({
      title: '理论力学·动力学举一反三大题库（第9–17章）',
      category: '理论力学 · 举一反三',
    });
    expect(profile.kind).toBe('mechanics');
    expect(profile.walkthroughTitle).toBe('图文联动 · 分步受力详解');
    expect(profile.scopeLabels.isolated).toBe('隔离体受力');
  });

  it('detects math, cs, and falls back to neutral general copy for unknown subjects', () => {
    expect(detectSubjectProfile({ deckTitle: '高等数学下册期末冲刺' }).kind).toBe('math');
    expect(detectSubjectProfile({ deckTitle: '操作系统与计算机网络核心考点' }).kind).toBe('cs');

    const general = detectSubjectProfile({ deckTitle: '微观经济学核心概念' });
    expect(general.kind).toBe('general');
    expect(general.walkthroughTitle).not.toContain('受力');
    expect(general.scopeLabels.isolated).not.toContain('受力');
  });
});
