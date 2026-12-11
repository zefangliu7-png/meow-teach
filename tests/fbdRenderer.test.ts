import { describe, expect, it } from 'vitest';
import { formatMathTspans, parseAndRenderFbdSpec, renderFbdSpecToSvg } from '../src/services/fbdRenderer';
import { parseAndRenderSceneDiagram } from '../src/services/sceneDiagramRenderer';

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
