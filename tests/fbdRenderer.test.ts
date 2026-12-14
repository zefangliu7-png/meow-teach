import { describe, expect, it } from 'vitest';
import { formatMathTspans, parseAndRenderFbdSpec, renderFbdSpecToSvg } from '../src/services/fbdRenderer';
import { diagnoseSavedDiagram, parseAndRenderSceneDiagram, questionMechanicsDiagram,
  validateMechanicsMatchesPrompt, type SceneDiagramSpec } from '../src/services/sceneDiagramRenderer';

describe('fbdRenderer deterministic SVG compiler', () => {
  it('renders true SVG <tspan> subscripts and superscripts and strips redundant arrows', () => {
    const tspans = formatMathTspans("F_f' ↑");
    expect(tspans).toContain('<tspan dy="3.8"');
    expect(tspans).toContain('f′');
    expect(tspans).not.toContain('↑');

    const supSub = formatMathTspans('a_{AC}^\\tau');
    expect(supSub).toContain('dy="3.8"');
    expect(supSub).toContain('AC');
    expect(supSub).toContain('dy="-5.0"');
    expect(supSub).toContain('τ');
  });

  it('compiles a declarative cart FBD spec into valid textbook-grade SVG', () => {
    const svg = renderFbdSpecToSvg({
      caption: '隔离体 · 仅看平板车 M',
      body: { type: 'cart', label: 'M', ground: true },
      forces: [
        { label: 'F', kind: 'external', at: 'right', dir: 'right' },
        { label: "F_f'", kind: 'friction', at: 'top', dir: 'left' },
        { label: "N_1'", kind: 'gravity', at: 'top', dir: 'down' },
        { label: 'Mg', kind: 'gravity', at: 'bottom', dir: 'down' },
        { label: 'N_0', kind: 'normal', at: 'bottom', dir: 'up' },
      ],
    });

    expect(svg.startsWith('<svg ')).toBe(true);
    expect(svg.endsWith('</svg>')).toBe(true);
    expect(svg).toContain('隔离体 · 仅看平板车 M');
    expect(svg).toContain('dy="3.8"');
    expect(svg).toContain('paint-order="stroke"');
  });

  it('safely validates untrusted LLM JSON in parseAndRenderFbdSpec', () => {
    expect(parseAndRenderFbdSpec(null)).toBeUndefined();
    expect(parseAndRenderFbdSpec({ body: { type: 'cylinder', label: 'm_1' }, forces: [] })).toBeUndefined();

    const svg = parseAndRenderFbdSpec({
      caption: '隔离体 · 均质圆柱 m₁',
      body: { type: 'cylinder', label: 'm_1', ground: true },
      forces: [{ label: 'F_f', kind: 'friction', at: 'bottom', dir: 'right' }],
      rotations: [{ label: '\\alpha', dir: 'cw', kind: 'inertia', dashed: true }],
    });
    expect(svg).toContain('<svg ');
    expect(svg).toContain('α');
  });
});

describe('sceneDiagramRenderer parametric textbook engine', () => {
  it('renders wedge_roller with exact trigonometry, true subscripts, and hatched ground', () => {
    const svg = parseAndRenderSceneDiagram({
      scene: 'wedge_roller',
      primaryLabel: 'M',
      secondaryLabel: 'm',
      bodyShape: 'cylinder',
      angleLabel: '\\alpha',
      motionLabel: 'a_r',
      baseMotionLabel: 'a',
      baseMotionDir: 'left',
    });
    expect(svg).toBeTruthy();
    expect(svg).toContain('url(#sc-hatch)');
    expect(svg).toContain('dy="3.8"'); // true subscript for a_r
    expect(svg).toContain('α');
    expect(svg).not.toContain('a_r'); // zero raw underscore!
  });

  it('renders stepped-hub pulley_roller_block and 2-DOF spring_mass_damper with smooth coils & DOF arrows', () => {
    const pulleySvg = parseAndRenderSceneDiagram({
      scene: 'pulley_roller_block',
      primaryLabel: 'm_1',
      secondaryLabel: 'm_2',
      tertiaryLabel: 'm_3',
      steppedHub: true,
      ropeAttach: 'inner-top',
    });
    expect(pulleySvg).toContain('stroke-dasharray="3 2"'); // concentric inner hub

    const vibSvg = parseAndRenderSceneDiagram({
      scene: 'spring_mass_damper',
      primaryLabel: 'm_1',
      secondaryLabel: 'm_2',
      springLabel: 'k_1, k_2',
      twoMasses: true,
    });
    expect(vibSvg).toContain('Q '); // smooth Bezier coil spring
    expect(vibSvg).toContain('>x<'); // DOF coordinate arrow label x_1 / x_2
    expect(vibSvg).not.toContain('k_1, k_2'); // cleanly split into k_1 and k_2
  });
});

describe('exam mechanics figures', () => {
  const scenes: [SceneDiagramSpec, string, string[]][] = [
    [{scene:'fixed_incline_roller', primaryLabel:'m_1', angleDeg:30, angleLabel:'\\alpha', radiusLabel:'R', motionLabel:'v_r', forceLabel:'F'},
      '圆柱在固定斜面上受力 F', ['rotate(-30)', 'α', '>R<', '>F<', 'url(#sc-hatch)']],
    [{scene:'cart_pendulum', primaryLabel:'M', secondaryLabel:'m_2', lengthLabel:'l', angleLabel:'\\theta', forceLabel:'P'},
      '平板车上悬挂单摆，受水平外力 P', ['θ','>M<','>l<','>P<','>O<']],
    [{scene:'rod_impact', primaryLabel:'m_1', secondaryLabel:'m_2', lengthLabel:'l', motionLabel:'v_0'},
      '小球水平撞击细杆', ['>O<','>A<','>B<','>l<','>v<']],
    [{scene:'rotating_rigid_body', primaryLabel:'m_1', bodyShape:'disk', lengthLabel:'e', motionLabel:'\\omega'},
      '偏心圆盘定轴转动', ['>C<','>O<','>e<','ω','r="68"']],
    [{scene:'rotating_track_slider', primaryLabel:'m', baseMotionLabel:'\\omega', motionLabel:'v_r', springLabel:'k'},
      '沿转盘导槽滑动的小球连接弹簧', ['>O<','>k<','ω','>v<','Q ']],
    [{scene:'roller_spring', primaryLabel:'m', radiusLabel:'R', springLabel:'k_1', surface:'incline', springAttach:'top'},
      '斜面上纯滚圆柱顶部接弹簧', ['Q ','>R<','>k<','url(#sc-hatch)','-52']],
  ];

  it.each(scenes)('validates, renders and preserves %s', (spec, text, markers) => {
    expect(validateMechanicsMatchesPrompt(spec, text)).toBe(true);
    const svg = questionMechanicsDiagram(spec, undefined, text)!;
    expect(svg).toContain('data-scene="' + spec.scene + '"');
    expect(svg).toContain('dy="3.8"');
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    for (const marker of markers) expect(svg).toContain(marker);
    expect(new DOMParser().parseFromString(svg,'image/svg+xml').querySelector('parsererror')).toBeNull();
    expect(diagnoseSavedDiagram(svg, text, 'mechanics')).toEqual({svg});
    expect(questionMechanicsDiagram(spec, undefined, '求质点位移')).toBeUndefined();
  });

  it('draws alternate shapes and omits optional forces and springs', () => {
    const block = parseAndRenderSceneDiagram({scene:'fixed_incline_roller',bodyShape:'block'})!;
    expect(block).toContain('width="48"');
    expect(block).not.toContain('<circle');
    expect(parseAndRenderSceneDiagram({scene:'cart_pendulum'})).not.toContain('url(#sc-arr-red)');
    expect(parseAndRenderSceneDiagram({scene:'rotating_rigid_body',bodyShape:'rod',motionLabel:'\\alpha'})).toContain('α');
    expect(parseAndRenderSceneDiagram({scene:'rotating_track_slider',bodyShape:'disk'})).not.toContain('Q ');
    expect(parseAndRenderSceneDiagram({scene:'roller_spring',surface:'horizontal'})).toContain('rotate(0)');
  });

  it('corrects only identifiable mismatches and preserves body labels', () => {
    const wedge = {scene:'wedge_roller',primaryLabel:'M',secondaryLabel:'m_2',baseMotionLabel:'a_M'} as const;
    for (const text of ['固定斜面上的滑块','倾角为 θ 的斜面上有物块','固定斜面放在光滑水平面上']) {
      const svg = questionMechanicsDiagram(wedge, null, text);
      expect(svg).toContain('data-scene="fixed_incline_roller"');
      expect(svg).toContain('>2<');
      expect(svg).not.toContain('>M<');
      expect(svg).not.toContain('<polygon');
    }
    expect(questionMechanicsDiagram(wedge, null, '光滑水平面上的楔块和滑块')).toContain('wedge_roller');
    const rod = questionMechanicsDiagram({scene:'disk_impact'},null,'小球与均质杆碰撞');
    expect(rod).toContain('rod_impact');
    expect(rod).not.toContain('r="46"');
    expect(questionMechanicsDiagram({scene:'disk_impact'},null,'小球撞击圆盘')).toContain('disk_impact');
  });

  it.each([
    ['wedge_roller','小车受力'], ['cart_roller','小车单摆'], ['pulley_roller_block','平板车'],
    ['rod_spring_rope','杆与球碰撞'], ['pendulum_spring','弹簧振子'], ['disk_impact','飞轮转动'],
    ['concave_roller','圆柱在平面上运动'], ['scissor_jack','质点运动'], ['spring_mass_damper','纯滚滚轮与弹簧'],
    ['cart_pendulum','小车上有木块'], ['rod_impact','杆静止'], ['roller_spring','平面纯滚圆柱'],
  ])('does not render %s for %s', (scene, text) => {
    expect(questionMechanicsDiagram({scene}, null, text)).toBeUndefined();
  });

  it('diagnoses legacy geometry without blanket filtering handwritten diagrams', () => {
    const hand = '<svg><polygon points="1,2 2,3 3,4"/><text>M</text></svg>';
    expect(diagnoseSavedDiagram(hand,'平面运动','mechanics')).toEqual({svg:hand});
    for (const scene of ['wedge_roller','scissor_jack','concave_roller','pulley_roller_block','disk_impact']) {
      const svg = parseAndRenderSceneDiagram({scene})!.replace(/ data-scene="[^"]+"/,'');
      const result = diagnoseSavedDiagram(svg,'质点沿直线运动','mechanics');
      expect(result.svg).toBeUndefined();
      expect(result.mismatchReason).toContain('已自动隐藏');
    }
    expect(diagnoseSavedDiagram('<svg id="ce-b"/>','求角速度','mechanics').svg).toBeUndefined();
    expect(diagnoseSavedDiagram(hand,'求面积','math')).toEqual({svg:hand});
  });

  it('allows only substantial inert raw figures and never substitutes one for a rejected spec', () => {
    const raw = '<svg><line x2="70"/><circle cx="24" cy="20" r="5"/><rect x="12" y="25" width="34" height="10"/><text>m</text></svg>';
    expect(questionMechanicsDiagram(null, raw, '平板车')).toContain('<circle');
    expect(questionMechanicsDiagram({scene:'unknown'}, raw, '平板车')).toBeUndefined();
    expect(questionMechanicsDiagram({scene:'cart_roller'}, raw, '单摆')).toBeUndefined();
    for (const bad of ['<svg/>','<svg><rect/></svg>',raw.replace('<svg>','<svg onload="alert(1)">'),
      raw.replace('<text>', '<script/><text>'),raw.replace('<text>', '<foreignObject/><text>'),
      raw.replace('<rect ', '<rect fill="url(https://invalid.example)" '), raw + raw]) {
      expect(questionMechanicsDiagram(undefined, bad, '平板车')).toBeUndefined();
    }
  });
});
