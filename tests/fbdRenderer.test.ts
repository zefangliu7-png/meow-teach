import { describe, expect, it } from 'vitest';
import { formatMathTspans, parseAndRenderFbdSpec, renderFbdSpecToSvg } from '../src/services/fbdRenderer';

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
