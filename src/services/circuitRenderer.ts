import { formatMathTspans } from './fbdRenderer';

export type CircuitElementKind =
  | 'voltage_source'
  | 'current_source'
  | 'resistor'
  | 'inductor'
  | 'capacitor'
  | 'impedance'
  | 'wire';

export interface CircuitElementSpec {
  kind: CircuitElementKind;
  label?: string;
  value?: string;
  /** Polarity/direction: '+' means + on top/left or arrow up/right; '-' means flipped */
  polarity?: '+' | '-' | 'up' | 'down' | 'left' | 'right';
}

export interface CircuitBranchSpec {
  elements: CircuitElementSpec[];
  currentLabel?: string;
  currentDir?: 'up' | 'down';
}

export interface PhasorSpec {
  label: string;
  /** Angle in degrees (0 = +x right, 90 = +y up, -90 = -y down) */
  angleDeg: number;
  /** Relative length 0.2..1.0 (default 0.85) */
  magnitude?: number;
  color?: 'blue' | 'red' | 'green' | 'amber' | 'purple' | 'slate';
  dashed?: boolean;
  /** Optional origin shift in normalized units (for vector addition head-to-tail) */
  fromIndex?: number;
}

export interface AngleArcSpec {
  fromDeg: number;
  toDeg: number;
  label: string;
}

export type CircuitTopology =
  | 'series_loop'
  | 'parallel_branches'
  | 'thevenin_equiv'
  | 'phasor_diagram'
  | 'three_phase'
  | 'transformer'
  | 'power_balance';

export interface CircuitSpec {
  topology: CircuitTopology;
  title?: string;
  // series_loop
  left?: CircuitElementSpec;
  top?: CircuitElementSpec;
  right?: CircuitElementSpec;
  bottom?: CircuitElementSpec;
  loopCurrentLabel?: string;
  portVoltageLabel?: string;
  portLabels?: [string, string];
  // parallel_branches
  branches?: CircuitBranchSpec[];
  totalCurrentLabel?: string;
  // thevenin_equiv
  edLabel?: string;
  rdLabel?: string;
  loadLabel?: string;
  loadVoltageLabel?: string;
  loadCurrentLabel?: string;
  // phasor_diagram
  phasors?: PhasorSpec[];
  semicircle?: boolean;
  angleArcs?: AngleArcSpec[];
  // three_phase
  connection?: 'Y0' | 'Y' | 'Delta';
  neutralBroken?: boolean;
  phaseLabels?: [string, string, string];
  lineVoltageLabel?: string;
  // transformer
  sourceLabel?: string;
  r0Label?: string;
  n1Label?: string;
  n2Label?: string;
  secondaryLoadLabel?: string;
  reflectedLabel?: string;
  // power_balance
  sources?: Array<{ label: string; value: string }>;
  loads?: Array<{ label: string; value: string }>;
  footerNote?: string;
}

const COLORS: Record<string, string> = {
  blue: '#2563EB',
  red: '#DC2626',
  green: '#059669',
  amber: '#D97706',
  purple: '#7C3AED',
  slate: '#334155',
};

const SVG_DEFS = `<defs>
  <marker id="ce-b" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,1.2 L9.5,5 L0,8.8 Z" fill="#2563EB"/></marker>
  <marker id="ce-r" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,1.2 L9.5,5 L0,8.8 Z" fill="#DC2626"/></marker>
  <marker id="ce-g" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,1.2 L9.5,5 L0,8.8 Z" fill="#059669"/></marker>
  <marker id="ce-a" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,1.2 L9.5,5 L0,8.8 Z" fill="#D97706"/></marker>
  <marker id="ce-p" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,1.2 L9.5,5 L0,8.8 Z" fill="#7C3AED"/></marker>
  <marker id="ce-s" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,1.2 L9.5,5 L0,8.8 Z" fill="#334155"/></marker>
</defs>`;

function markerId(color?: string): string {
  switch (color) {
    case 'red':
      return 'url(#ce-r)';
    case 'green':
      return 'url(#ce-g)';
    case 'amber':
      return 'url(#ce-a)';
    case 'purple':
      return 'url(#ce-p)';
    case 'slate':
      return 'url(#ce-s)';
    default:
      return 'url(#ce-b)';
  }
}

function cleanRawMath(s: string): string {
  return s
    .replace(/\$/g, '')
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/\^?\{?\\circ\}?/g, '°')
    .replace(/\\Omega/g, 'Ω')
    .replace(/\\angle/g, '∠')
    .replace(/\\varphi/g, 'φ')
    .replace(/\\phi/g, 'φ')
    .replace(/\\omega/g, 'ω')
    .replace(/\\mu/g, 'μ')
    .replace(/\\Delta/g, 'Δ')
    .replace(/\\sqrt\{3\}/g, '√3')
    .replace(/\\cdot/g, '·')
    .replace(/\\times/g, '×')
    .replace(/[↑↓→←]/g, '')
    .trim();
}

/**
 * Renders mixed Chinese + math text with proper `<tspan>` subscripts so raw `U_ab`
 * never leaks into titles, banners, or power balance boxes.
 */
function renderMixedText(
  x: number,
  y: number,
  raw: string,
  fill = '#334155',
  size = 11,
  anchor: 'start' | 'middle' | 'end' = 'middle',
  weight = '600'
): string {
  const cleaned = cleanRawMath(raw);
  if (!cleaned) return '';
  return (
    `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}" ` +
    `font-size="${size}" font-weight="${weight}" fill="${fill}" ` +
    `paint-order="stroke" stroke="#FCFCFB" stroke-width="3" stroke-linejoin="round">` +
    `${formatMathTspans(cleaned)}</text>`
  );
}

function renderMathLabel(
  x: number,
  y: number,
  raw: string,
  fill = '#1E293B',
  size = 11.5,
  anchor: 'start' | 'middle' | 'end' = 'middle'
): string {
  const cleaned = cleanRawMath(raw);
  if (!cleaned) return '';
  const hasDot = /\\dot(?:\{([A-Za-z])\}|\s+([A-Za-z]))/.test(cleaned);
  const stripped = cleaned.replace(/\\dot(?:\{([A-Za-z])\}|\s+([A-Za-z]))/g, (_, a, b) => a || b);
  const dotEl = hasDot
    ? `<circle cx="${(anchor === 'middle' ? x : anchor === 'start' ? x + 4.2 : x - 4.2).toFixed(1)}" cy="${(y - size * 0.92).toFixed(1)}" r="1.35" fill="${fill}"/>`
    : '';
  return (
    `${dotEl}<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}" ` +
    `font-family="Georgia, 'Times New Roman', serif" font-size="${size}" font-weight="600" ` +
    `fill="${fill}" paint-order="stroke" stroke="#FCFCFB" stroke-width="3.2" stroke-linejoin="round">` +
    `${formatMathTspans(stripped)}</text>`
  );
}

function renderTitleBanner(title?: string, width = 360): string {
  if (!title) return '';
  const safe = cleanRawMath(title).slice(0, 32);
  return renderMixedText(width / 2, 18, safe, '#475569', 10.8, 'middle', '600');
}

/**
 * Splits element label & value cleanly without ever producing double `=` like `U_R = 6V = 3Ω`.
 */
function splitLabelAndValue(
  el: CircuitElementSpec,
  fallbackSymbol: string
): { primary: string; secondary: string } {
  const rawLabel = cleanRawMath(el.label ?? '');
  const rawValue = cleanRawMath(el.value ?? '');
  if (!rawLabel && !rawValue) return { primary: fallbackSymbol, secondary: '' };
  if (rawLabel && !rawValue) return { primary: rawLabel, secondary: '' };
  if (!rawLabel && rawValue) return { primary: rawValue, secondary: '' };
  if (rawLabel.toLowerCase() === rawValue.toLowerCase()) {
    return { primary: rawLabel, secondary: '' };
  }
  return { primary: rawLabel, secondary: rawValue };
}

/** Draws a single vertical or horizontal circuit element centered at (cx, cy). */
function drawElement(
  el: CircuitElementSpec | undefined,
  cx: number,
  cy: number,
  orientation: 'v' | 'h',
  labelSide: 'left' | 'right' | 'top' | 'bottom'
): string {
  if (!el || el.kind === 'wire') return '';
  const parts: string[] = [];
  const pol = el.polarity ?? '+';

  const labelPos = () => {
    if (labelSide === 'left') return { x: cx - 22, y: cy + 3, anchor: 'end' as const };
    if (labelSide === 'right') return { x: cx + 22, y: cy + 3, anchor: 'start' as const };
    if (labelSide === 'top') return { x: cx, y: cy - 17, anchor: 'middle' as const };
    return { x: cx, y: cy + 26, anchor: 'middle' as const };
  };

  if (el.kind === 'resistor' || el.kind === 'impedance') {
    const fill = el.kind === 'impedance' ? '#FEF3C7' : '#EFF6FF';
    const stroke = el.kind === 'impedance' ? '#D97706' : '#1E3A8A';
    const { primary, secondary } = splitLabelAndValue(el, el.kind === 'impedance' ? 'Z' : 'R');

    if (orientation === 'h') {
      // Wide clean horizontal resistor: put concise value (e.g. 3Ω) inside box when short!
      parts.push(
        `<rect x="${cx - 26}" y="${cy - 9}" width="52" height="18" rx="2.5" fill="${fill}" stroke="${stroke}" stroke-width="1.75"/>`
      );
      if (secondary && secondary.length <= 7) {
        parts.push(renderMathLabel(cx, cy + 4, secondary, stroke, 10, 'middle'));
        const p = labelPos();
        parts.push(renderMathLabel(p.x, p.y, primary, stroke, 11.2, p.anchor));
      } else {
        const p = labelPos();
        const combined = secondary && !primary.includes('=') ? `${primary} = ${secondary}` : primary;
        parts.push(renderMathLabel(p.x, p.y, combined, stroke, 11, p.anchor));
      }
    } else {
      parts.push(
        `<rect x="${cx - 8}" y="${cy - 20}" width="16" height="40" rx="2.5" fill="${fill}" stroke="${stroke}" stroke-width="1.75"/>`
      );
      const p = labelPos();
      if (secondary) {
        parts.push(renderMathLabel(p.x, p.y - 5, primary, stroke, 11, p.anchor));
        parts.push(renderMathLabel(p.x, p.y + 9, secondary, stroke, 9.8, p.anchor));
      } else {
        parts.push(renderMathLabel(p.x, p.y, primary, stroke, 11, p.anchor));
      }
    }
  } else if (el.kind === 'inductor') {
    const { primary, secondary } = splitLabelAndValue(el, 'L');
    if (orientation === 'h') {
      parts.push(`<rect x="${cx - 24}" y="${cy - 6}" width="48" height="12" fill="#FCFCFB"/>`);
      parts.push(
        `<path d="M${cx - 24},${cy} C${cx - 24},${cy - 11} ${cx - 8},${cy - 11} ${cx - 8},${cy} ` +
          `C${cx - 8},${cy - 11} ${cx + 8},${cy - 11} ${cx + 8},${cy} ` +
          `C${cx + 8},${cy - 11} ${cx + 24},${cy - 11} ${cx + 24},${cy}" fill="none" stroke="#059669" stroke-width="1.9"/>`
      );
    } else {
      parts.push(`<rect x="${cx - 6}" y="${cy - 21}" width="12" height="42" fill="#FCFCFB"/>`);
      parts.push(
        `<path d="M${cx},${cy - 21} C${cx + 11},${cy - 21} ${cx + 11},${cy - 7} ${cx},${cy - 7} ` +
          `C${cx + 11},${cy - 7} ${cx + 11},${cy + 7} ${cx},${cy + 7} ` +
          `C${cx + 11},${cy + 7} ${cx + 11},${cy + 21} ${cx},${cy + 21}" fill="none" stroke="#059669" stroke-width="1.9"/>`
      );
    }
    const p = labelPos();
    const combined = secondary && !primary.includes('=') ? `${primary} = ${secondary}` : primary;
    parts.push(renderMathLabel(p.x, p.y, combined, '#059669', 11, p.anchor));
  } else if (el.kind === 'capacitor') {
    const { primary, secondary } = splitLabelAndValue(el, 'C');
    if (orientation === 'h') {
      parts.push(`<rect x="${cx - 4}" y="${cy - 12}" width="8" height="24" fill="#FCFCFB"/>`);
      parts.push(`<line x1="${cx - 4}" y1="${cy - 11}" x2="${cx - 4}" y2="${cy + 11}" stroke="#7C3AED" stroke-width="2.2"/>`);
      parts.push(`<line x1="${cx + 4}" y1="${cy - 11}" x2="${cx + 4}" y2="${cy + 11}" stroke="#7C3AED" stroke-width="2.2"/>`);
    } else {
      parts.push(`<rect x="${cx - 12}" y="${cy - 4}" width="24" height="8" fill="#FCFCFB"/>`);
      parts.push(`<line x1="${cx - 11}" y1="${cy - 4}" x2="${cx + 11}" y2="${cy - 4}" stroke="#7C3AED" stroke-width="2.2"/>`);
      parts.push(`<line x1="${cx - 11}" y1="${cy + 4}" x2="${cx + 11}" y2="${cy + 4}" stroke="#7C3AED" stroke-width="2.2"/>`);
    }
    const p = labelPos();
    const combined = secondary && !primary.includes('=') ? `${primary} = ${secondary}` : primary;
    parts.push(renderMathLabel(p.x, p.y, combined, '#7C3AED', 11, p.anchor));
  } else if (el.kind === 'voltage_source') {
    const { primary, secondary } = splitLabelAndValue(el, 'E');
    parts.push(`<circle cx="${cx}" cy="${cy}" r="15" fill="#ECFDF5" stroke="#059669" stroke-width="1.8"/>`);
    const isFlipped = pol === '-' || pol === 'down' || pol === 'left';
    if (orientation === 'v') {
      parts.push(`<line x1="${cx}" y1="${cy - 15}" x2="${cx}" y2="${cy + 15}" stroke="#059669" stroke-width="1.35"/>`);
      const topSign = isFlipped ? '−' : '+';
      const botSign = isFlipped ? '+' : '−';
      const sx = labelSide === 'left' ? cx - 20 : cx + 20;
      parts.push(`<text x="${sx}" y="${cy - 11}" text-anchor="middle" font-size="12.5" font-weight="700" fill="#059669">${topSign}</text>`);
      parts.push(`<text x="${sx}" y="${cy + 19}" text-anchor="middle" font-size="12.5" font-weight="700" fill="#059669">${botSign}</text>`);
    } else {
      parts.push(`<line x1="${cx - 15}" y1="${cy}" x2="${cx + 15}" y2="${cy}" stroke="#059669" stroke-width="1.35"/>`);
      const leftSign = isFlipped ? '−' : '+';
      const rightSign = isFlipped ? '+' : '−';
      parts.push(`<text x="${cx - 19}" y="${cy - 8}" text-anchor="middle" font-size="12.5" font-weight="700" fill="#059669">${leftSign}</text>`);
      parts.push(`<text x="${cx + 19}" y="${cy - 8}" text-anchor="middle" font-size="12.5" font-weight="700" fill="#059669">${rightSign}</text>`);
    }
    const p = labelPos();
    const ox = labelSide === 'left' ? p.x - 8 : labelSide === 'right' ? p.x + 8 : p.x;
    parts.push(renderMathLabel(ox, secondary ? p.y - 5 : p.y, primary, '#059669', 11.5, p.anchor));
    if (secondary) {
      parts.push(renderMathLabel(ox, p.y + 9, secondary, '#047857', 9.8, p.anchor));
    }
  } else if (el.kind === 'current_source') {
    const { primary, secondary } = splitLabelAndValue(el, 'I_S');
    parts.push(`<circle cx="${cx}" cy="${cy}" r="15" fill="#FEF2F2" stroke="#DC2626" stroke-width="1.8"/>`);
    const isFlipped = pol === '-' || pol === 'down' || pol === 'left';
    if (orientation === 'v') {
      parts.push(`<line x1="${cx - 15}" y1="${cy}" x2="${cx + 15}" y2="${cy}" stroke="#DC2626" stroke-width="1.35"/>`);
      const ax = labelSide === 'left' ? cx - 22 : cx + 22;
      const y1 = isFlipped ? cy - 14 : cy + 14;
      const y2 = isFlipped ? cy + 14 : cy - 14;
      parts.push(`<line x1="${ax}" y1="${y1}" x2="${ax}" y2="${y2}" stroke="#DC2626" stroke-width="1.9" marker-end="url(#ce-r)"/>`);
    } else {
      parts.push(`<line x1="${cx}" y1="${cy - 15}" x2="${cx}" y2="${cy + 15}" stroke="#DC2626" stroke-width="1.35"/>`);
      const ay = labelSide === 'top' ? cy - 21 : cy + 21;
      const x1 = isFlipped ? cx + 14 : cx - 14;
      const x2 = isFlipped ? cx - 14 : cx + 14;
      parts.push(`<line x1="${x1}" y1="${ay}" x2="${x2}" y2="${ay}" stroke="#DC2626" stroke-width="1.9" marker-end="url(#ce-r)"/>`);
    }
    const p = labelPos();
    const ox = labelSide === 'left' ? p.x - 10 : labelSide === 'right' ? p.x + 10 : p.x;
    parts.push(renderMathLabel(ox, secondary ? p.y - 5 : p.y, primary, '#DC2626', 11.5, p.anchor));
    if (secondary) {
      parts.push(renderMathLabel(ox, p.y + 9, secondary, '#B91C1C', 9.8, p.anchor));
    }
  }

  return parts.join('\n');
}

function renderSeriesLoop(spec: CircuitSpec): string {
  // Generous 360 x 216 textbook canvas with strictly separated non-overlapping zones
  const W = 360;
  const H = 216;
  const xL = 88;
  const xR = 272;
  const yT = 64;
  const yB = 176;
  const cx = (xL + xR) / 2; // 180
  const cy = (yT + yB) / 2; // 120

  const parts: string[] = [renderTitleBanner(spec.title, W)];
  // Main loop rectangle
  parts.push(`<rect x="${xL}" y="${yT}" width="${xR - xL}" height="${yB - yT}" fill="none" stroke="#1E293B" stroke-width="1.9"/>`);

  // Place top element slightly left of center if there is a loopCurrentLabel on the top-right wire,
  // or centered if loopCurrentLabel is a KVL loop indicator inside the box.
  const loopLbl = cleanRawMath(spec.loopCurrentLabel ?? '');
  const isKvlProse = /kvl|绕行|顺时针|逆时针/i.test(loopLbl) || loopLbl.length > 9;
  const topCx = loopLbl && !isKvlProse ? cx - 22 : cx;

  parts.push(drawElement(spec.left, xL, cy, 'v', 'left'));
  parts.push(drawElement(spec.top, topCx, yT, 'h', 'top'));
  parts.push(drawElement(spec.right, xR, cy, 'v', 'right'));
  parts.push(drawElement(spec.bottom, cx, yB, 'h', 'bottom'));

  if (spec.portLabels) {
    parts.push(`<circle cx="${xL}" cy="${yT}" r="3.2" fill="#1E293B"/>`);
    parts.push(`<circle cx="${xL}" cy="${yB}" r="3.2" fill="#1E293B"/>`);
    parts.push(renderMathLabel(xL - 10, yT - 6, spec.portLabels[0], '#1E293B', 11.5, 'end'));
    parts.push(renderMathLabel(xL - 10, yB + 15, spec.portLabels[1], '#1E293B', 11.5, 'end'));
  }

  if (spec.portVoltageLabel) {
    const vx = xL + 28;
    parts.push(`<line x1="${vx}" y1="${yT + 12}" x2="${vx}" y2="${yB - 12}" stroke="#D97706" stroke-width="1.9" marker-end="url(#ce-a)"/>`);
    parts.push(renderMathLabel(vx + 8, cy + 4, spec.portVoltageLabel, '#D97706', 11.2, 'start'));
  }

  if (loopLbl) {
    if (isKvlProse) {
      // Draw a neat clockwise dashed KVL arc safely inside the right-center of the loop!
      const kx = spec.portVoltageLabel ? xR - 54 : cx;
      const ky = cy;
      parts.push(
        `<path d="M${kx - 16},${ky - 12} A18,18 0 1,1 ${kx - 16},${ky + 12}" fill="none" stroke="#2563EB" stroke-width="1.6" stroke-dasharray="3.5 2.5" marker-end="url(#ce-b)"/>`
      );
      parts.push(renderMixedText(kx, ky + 4, loopLbl.slice(0, 10), '#2563EB', 9.5, 'middle', '600'));
    } else {
      // Short current symbol (e.g. I = 2A) on the clear top-right wire segment, well clear of top element!
      const ax1 = topCx + 42;
      const ax2 = xR - 8;
      parts.push(`<line x1="${ax1}" y1="${yT - 10}" x2="${ax2}" y2="${yT - 10}" stroke="#2563EB" stroke-width="1.8" marker-end="url(#ce-b)"/>`);
      parts.push(renderMathLabel((ax1 + ax2) / 2, yT - 17, loopLbl, '#2563EB', 10.8, 'middle'));
    }
  }

  return wrapSvg(W, H, parts.join('\n'));
}

function renderParallelBranches(spec: CircuitSpec): string {
  const branches = (spec.branches ?? []).slice(0, 4);
  if (branches.length < 2) {
    return renderSeriesLoop({
      topology: 'series_loop',
      title: spec.title,
      left: branches[0]?.elements?.[0] ?? { kind: 'voltage_source', label: 'U' },
      right: { kind: 'resistor', label: 'R' },
    });
  }

  const W = 360;
  const H = 205;
  const parts: string[] = [renderTitleBanner(spec.title, W)];
  const xStart = 72;
  const xEnd = 290;
  const yT = 50;
  const yB = 176;
  const xs = branches.map((_, i) => xStart + ((xEnd - xStart) * i) / (branches.length - 1));

  parts.push(`<line x1="${xStart}" y1="${yT}" x2="${xEnd}" y2="${yT}" stroke="#1E293B" stroke-width="1.9"/>`);
  parts.push(`<line x1="${xStart}" y1="${yB}" x2="${xEnd}" y2="${yB}" stroke="#1E293B" stroke-width="1.9"/>`);

  branches.forEach((b, idx) => {
    const x = xs[idx];
    parts.push(`<line x1="${x}" y1="${yT}" x2="${x}" y2="${yB}" stroke="#1E293B" stroke-width="1.8"/>`);
    if (idx > 0 && idx < branches.length - 1) {
      parts.push(`<circle cx="${x}" cy="${yT}" r="2.8" fill="#1E293B"/>`);
      parts.push(`<circle cx="${x}" cy="${yB}" r="2.8" fill="#1E293B"/>`);
    }
    const els = (b.elements ?? []).slice(0, 2);
    const side: 'left' | 'right' = idx === 0 ? 'left' : 'right';
    if (els.length === 1) {
      parts.push(drawElement(els[0], x, (yT + yB) / 2, 'v', side));
    } else if (els.length === 2) {
      parts.push(drawElement(els[0], x, yT + 36, 'v', side));
      parts.push(drawElement(els[1], x, yB - 36, 'v', side));
    }
    if (b.currentLabel) {
      const ax = idx === branches.length - 1 ? x + 16 : x - 14;
      const y1 = b.currentDir === 'up' ? yT + 22 : yT + 6;
      const y2 = b.currentDir === 'up' ? yT + 6 : yT + 22;
      parts.push(`<line x1="${ax}" y1="${y1}" x2="${ax}" y2="${y2}" stroke="#2563EB" stroke-width="1.6" marker-end="url(#ce-b)"/>`);
      parts.push(
        renderMathLabel(
          ax + (idx === branches.length - 1 ? 6 : -6),
          yT + 17,
          b.currentLabel,
          '#2563EB',
          10,
          idx === branches.length - 1 ? 'start' : 'end'
        )
      );
    }
  });

  if (spec.totalCurrentLabel) {
    parts.push(`<line x1="${xStart + 14}" y1="${yT - 10}" x2="${xStart + 50}" y2="${yT - 10}" stroke="#DC2626" stroke-width="1.8" marker-end="url(#ce-r)"/>`);
    parts.push(renderMathLabel(xStart + 32, yT - 16, spec.totalCurrentLabel, '#DC2626', 10.5, 'middle'));
  }

  return wrapSvg(W, H, parts.join('\n'));
}

function renderTheveninEquiv(spec: CircuitSpec): string {
  const W = 360;
  const H = 200;
  const parts: string[] = [renderTitleBanner(spec.title, W)];
  parts.push('<rect x="28" y="34" width="150" height="144" rx="8" fill="#F8FAFC" stroke="#059669" stroke-width="1.3" stroke-dasharray="5 3"/>');
  parts.push('<text x="103" y="49" text-anchor="middle" font-size="9.8" font-weight="600" fill="#059669">戴维南等效电源</text>');
  parts.push('<line x1="78" y1="60" x2="262" y2="60" stroke="#1E293B" stroke-width="1.9"/>');
  parts.push('<line x1="78" y1="162" x2="262" y2="162" stroke="#1E293B" stroke-width="1.9"/>');
  parts.push('<line x1="78" y1="60" x2="78" y2="162" stroke="#1E293B" stroke-width="1.9"/>');
  parts.push('<line x1="262" y1="60" x2="262" y2="162" stroke="#1E293B" stroke-width="1.9"/>');

  parts.push(drawElement({ kind: 'resistor', label: spec.rdLabel || 'R_d' }, 78, 84, 'v', 'right'));
  parts.push(drawElement({ kind: 'voltage_source', label: spec.edLabel || 'E_d', polarity: '+' }, 78, 134, 'v', 'right'));
  parts.push(drawElement({ kind: 'impedance', label: spec.loadLabel || 'R_L' }, 262, 111, 'v', 'left'));

  parts.push('<circle cx="178" cy="60" r="3.2" fill="#DC2626"/>');
  parts.push('<circle cx="178" cy="162" r="3.2" fill="#DC2626"/>');
  parts.push(renderMathLabel(178, 52, 'A', '#DC2626', 11.5, 'middle'));
  parts.push(renderMathLabel(178, 178, 'B', '#DC2626', 11.5, 'middle'));

  if (spec.loadCurrentLabel) {
    parts.push('<line x1="194" y1="49" x2="234" y2="49" stroke="#2563EB" stroke-width="1.8" marker-end="url(#ce-b)"/>');
    parts.push(renderMathLabel(214, 42, spec.loadCurrentLabel, '#2563EB', 11, 'middle'));
  }
  if (spec.loadVoltageLabel) {
    parts.push('<line x1="286" y1="70" x2="286" y2="152" stroke="#DC2626" stroke-width="1.8" marker-end="url(#ce-r)"/>');
    parts.push(renderMathLabel(295, 115, spec.loadVoltageLabel, '#DC2626', 11.2, 'start'));
  }

  return wrapSvg(W, H, parts.join('\n'));
}

function renderPhasorDiagram(spec: CircuitSpec): string {
  const phasors = (spec.phasors ?? []).slice(0, 6);
  const W = 360;
  const H = 216;
  const parts: string[] = [renderTitleBanner(spec.title, W)];

  // First pass: compute normalized coordinates (origin at 0,0) so we can auto-fit inside safe margins!
  const normPts: Array<{ sx: number; sy: number; ex: number; ey: number; rad: number }> = [];
  let minX = 0;
  let maxX = spec.semicircle ? 1.0 : 0.0;
  let minY = 0;
  let maxY = spec.semicircle ? 0.52 : 0.0;

  phasors.forEach((p) => {
    const mag = Math.max(0.25, Math.min(1.0, p.magnitude ?? 0.85));
    const rad = (p.angleDeg * Math.PI) / 180;
    const prev =
      typeof p.fromIndex === 'number' && normPts[p.fromIndex]
        ? { x: normPts[p.fromIndex].ex, y: normPts[p.fromIndex].ey }
        : { x: 0, y: 0 };
    const ex = prev.x + mag * Math.cos(rad);
    const ey = prev.y + mag * Math.sin(rad); // mathematical +y is UP
    normPts.push({ sx: prev.x, sy: prev.y, ex, ey, rad });
    minX = Math.min(minX, prev.x, ex);
    maxX = Math.max(maxX, prev.x, ex);
    minY = Math.min(minY, prev.y, ey);
    maxY = Math.max(maxY, prev.y, ey);
  });

  const padL = 56;
  const padR = 56;
  const padT = 44;
  const padB = 34;
  const availW = W - padL - padR;
  const availH = H - padT - padB;
  const spanX = Math.max(0.6, maxX - minX);
  const spanY = Math.max(0.6, maxY - minY);
  const scale = Math.min(availW / spanX, availH / spanY);

  const ox = padL + (availW - spanX * scale) / 2 - minX * scale;
  const oy = padT + (availH - spanY * scale) / 2 + maxY * scale;

  parts.push(`<line x1="24" y1="${oy.toFixed(1)}" x2="${W - 24}" y2="${oy.toFixed(1)}" stroke="#CBD5E1" stroke-width="1" stroke-dasharray="3 3"/>`);
  parts.push(`<line x1="${ox.toFixed(1)}" y1="30" x2="${ox.toFixed(1)}" y2="${H - 16}" stroke="#CBD5E1" stroke-width="1" stroke-dasharray="3 3"/>`);

  if (spec.semicircle) {
    const r = (scale * 1.0) / 2;
    parts.push(
      `<path d="M${ox.toFixed(1)},${oy.toFixed(1)} A${r.toFixed(1)},${r.toFixed(1)} 0 0,1 ${(ox + scale).toFixed(1)},${oy.toFixed(1)}" fill="#ECFDF5" fill-opacity="0.35" stroke="#64748B" stroke-width="1.4" stroke-dasharray="4 3"/>`
    );
  }

  const placedLabels: Array<{ x: number; y: number }> = [];

  phasors.forEach((p, idx) => {
    const pt = normPts[idx];
    const sx = ox + pt.sx * scale;
    const sy = oy - pt.sy * scale;
    const ex = ox + pt.ex * scale;
    const ey = oy - pt.ey * scale;

    const colorKey = p.color ?? (['blue', 'red', 'green', 'purple', 'amber', 'slate'][idx % 6] as string);
    const stroke = COLORS[colorKey] ?? '#2563EB';
    const dash = p.dashed ? ' stroke-dasharray="4 3"' : '';
    parts.push(
      `<line x1="${sx.toFixed(1)}" y1="${sy.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" ` +
        `stroke="${stroke}" stroke-width="2.2"${dash} marker-end="${markerId(colorKey)}"/>`
    );

    let lx = ex + 14 * Math.cos(pt.rad);
    let ly = ey - 14 * Math.sin(pt.rad) + (Math.sin(pt.rad) < -0.2 ? 6 : 2);
    lx = Math.max(32, Math.min(W - 32, lx));
    ly = Math.max(34, Math.min(H - 12, ly));
    for (const prev of placedLabels) {
      if (Math.hypot(lx - prev.x, ly - prev.y) < 22) {
        ly += ly < oy ? -15 : 15;
      }
    }
    placedLabels.push({ x: lx, y: ly });

    const anchor: 'start' | 'middle' | 'end' =
      Math.cos(pt.rad) > 0.25 ? 'start' : Math.cos(pt.rad) < -0.25 ? 'end' : 'middle';
    parts.push(renderMathLabel(lx, ly, p.label, stroke, 11, anchor));
  });

  (spec.angleArcs ?? []).slice(0, 3).forEach((arc, i) => {
    const r = Math.min(28 + i * 10, scale * 0.35);
    const a1 = (arc.fromDeg * Math.PI) / 180;
    const a2 = (arc.toDeg * Math.PI) / 180;
    const x1 = ox + r * Math.cos(a1);
    const y1 = oy - r * Math.sin(a1);
    const x2 = ox + r * Math.cos(a2);
    const y2 = oy - r * Math.sin(a2);
    const sweep = arc.toDeg > arc.fromDeg ? 0 : 1;
    parts.push(`<path d="M${x1.toFixed(1)},${y1.toFixed(1)} A${r.toFixed(1)},${r.toFixed(1)} 0 0,${sweep} ${x2.toFixed(1)},${y2.toFixed(1)}" fill="none" stroke="#D97706" stroke-width="1.3"/>`);
    const mid = ((arc.fromDeg + arc.toDeg) / 2) * (Math.PI / 180);
    parts.push(renderMathLabel(ox + (r + 13) * Math.cos(mid), oy - (r + 13) * Math.sin(mid) + 3, arc.label, '#D97706', 10, 'middle'));
  });

  parts.push(`<circle cx="${ox.toFixed(1)}" cy="${oy.toFixed(1)}" r="3" fill="#1E293B"/>`);
  return wrapSvg(W, H, parts.join('\n'));
}

function renderThreePhase(spec: CircuitSpec): string {
  const conn = spec.connection ?? 'Y0';
  const labels = spec.phaseLabels ?? ['Z_1', 'Z_2', 'Z_3'];
  const W = 360;
  const H = 196;
  const parts: string[] = [renderTitleBanner(spec.title, W)];

  const lineColors = ['#DC2626', '#059669', '#2563EB'];
  const lineNames = ['L_1', 'L_2', 'L_3'];
  const ys = conn === 'Delta' ? [40,90,173] : [40,80,120];

  ys.forEach((y, i) => {
    parts.push(`<line x1="40" y1="${y}" x2="${conn === 'Delta' ? [230,158,302][i] : 182 + i * 44}" y2="${y}" stroke="${lineColors[i]}" stroke-width="1.8"/>`);
    parts.push(renderMathLabel(22, y + 4, lineNames[i], lineColors[i], 10.8, 'middle'));
  });

  if (conn === 'Delta') {
    // End each line on its own vertex and mark all three branch impedances.
    parts.push('<path d="M158 90V150 M302 173V150 M230 40L158 150H302Z" fill="none" stroke="#334155" stroke-width="1.8"/>');
    [[194,95,-57],[230,150,0],[266,95,57]].forEach(([x,y,angle],i)=>{
      parts.push(`<rect x="${x-15}" y="${y-7}" width="30" height="14" transform="rotate(${angle} ${x} ${y})" fill="#EFF6FF" stroke="#1E3A8A" stroke-width="1.5"/>`);
      parts.push(renderMathLabel([174,230,293][i], [105,129,105][i],labels[i],'#1E3A8A',11,'middle'));
    });
    parts.push(renderMixedText(230, 188, spec.lineVoltageLabel || 'Δ 联结: U_p = U_l', '#475569', 10.2, 'middle'));
  } else {
    const ny = 160;
    if (conn === 'Y0') {
      parts.push(`<line x1="40" y1="${ny}" x2="270" y2="${ny}" stroke="#334155" stroke-width="1.8" stroke-dasharray="6 3"/>`);
      parts.push(renderMathLabel(22, ny + 4, 'N', '#334155', 10.8, 'middle'));
      if (spec.neutralBroken) {
        parts.push(`<line x1="100" y1="${ny - 7}" x2="114" y2="${ny + 7}" stroke="#DC2626" stroke-width="2.2"/>`);
        parts.push(`<line x1="114" y1="${ny - 7}" x2="100" y2="${ny + 7}" stroke="#DC2626" stroke-width="2.2"/>`);
        parts.push('<text x="107" y="182" text-anchor="middle" font-size="9.8" font-weight="600" fill="#DC2626">中线断开</text>');
      }
    } else {
      parts.push(`<line x1="182" y1="${ny}" x2="270" y2="${ny}" stroke="#334155" stroke-width="1.8"/>`);
    }
    [0, 1, 2].forEach((i) => {
      const x = 182 + i * 44;
      parts.push(`<line x1="${x}" y1="${ys[i]}" x2="${x}" y2="${ny}" stroke="${lineColors[i]}" stroke-width="1.6"/>`);
      parts.push(`<rect x="${x - 7}" y="${ny - 34}" width="14" height="24" rx="1.5" fill="#EFF6FF" stroke="${lineColors[i]}" stroke-width="1.5"/>`);
      parts.push(renderMathLabel(x, ny - 40, labels[i], lineColors[i], 10, 'middle'));
    });
    parts.push(`<circle cx="226" cy="${ny}" r="3.4" fill="#334155"/>`);
    parts.push(renderMathLabel(226, 182, "N'", '#334155', 10.8, 'middle'));
  }

  return wrapSvg(W, H, parts.join('\n'));
}

function renderTransformer(spec: CircuitSpec): string {
  const W = 360;
  const H = 198;
  const parts: string[] = [renderTitleBanner(spec.title, W)];
  parts.push('<line x1="38" y1="46" x2="132" y2="46" stroke="#1E293B" stroke-width="1.8"/>');
  parts.push('<line x1="38" y1="154" x2="132" y2="154" stroke="#1E293B" stroke-width="1.8"/>');
  parts.push('<line x1="38" y1="46" x2="38" y2="154" stroke="#1E293B" stroke-width="1.8"/>');
  parts.push(drawElement({ kind: 'resistor', label: spec.r0Label || 'R_0' }, 38, 72, 'v', 'right'));
  parts.push(drawElement({ kind: 'voltage_source', label: spec.sourceLabel || 'E' }, 38, 124, 'v', 'right'));

  parts.push('<path d="M132,46 L132,62 C142,62 142,74 132,74 C142,74 142,86 132,86 C142,86 142,98 132,98 C142,98 142,110 132,110 L132,154" fill="none" stroke="#1E3A8A" stroke-width="2"/>');
  parts.push('<circle cx="123" cy="58" r="3" fill="#DC2626"/>');
  parts.push(renderMathLabel(116, 102, spec.n1Label || 'N_1', '#1E3A8A', 11, 'end'));

  parts.push('<line x1="154" y1="54" x2="154" y2="144" stroke="#334155" stroke-width="2.2"/>');
  parts.push('<line x1="163" y1="54" x2="163" y2="144" stroke="#334155" stroke-width="2.2"/>');

  parts.push('<path d="M185,46 L185,62 C175,62 175,74 185,74 C175,74 175,86 185,86 C175,86 175,98 185,98 C175,98 175,110 185,110 L185,154" fill="none" stroke="#D97706" stroke-width="2"/>');
  parts.push('<circle cx="194" cy="58" r="3" fill="#DC2626"/>');
  parts.push(renderMathLabel(201, 102, spec.n2Label || 'N_2', '#D97706', 11, 'start'));

  parts.push('<line x1="185" y1="46" x2="256" y2="46" stroke="#1E293B" stroke-width="1.8"/>');
  parts.push('<line x1="185" y1="154" x2="256" y2="154" stroke="#1E293B" stroke-width="1.8"/>');
  parts.push('<line x1="256" y1="46" x2="256" y2="154" stroke="#1E293B" stroke-width="1.8"/>');
  parts.push(drawElement({ kind: 'impedance', label: spec.secondaryLoadLabel || 'R_L' }, 256, 100, 'v', 'right'));

  if (spec.reflectedLabel) {
    parts.push(renderMixedText(180, 182, spec.reflectedLabel, '#059669', 10.5, 'middle'));
  }

  return wrapSvg(W, H, parts.join('\n'));
}

function renderPowerBalance(spec: CircuitSpec): string {
  const sources = (spec.sources ?? [{ label: '电源发出', value: 'P_发' }]).slice(0, 3);
  const loads = (spec.loads ?? [{ label: '负载吸收', value: 'P_吸' }]).slice(0, 3);
  const W = 360;
  const H = 192;
  const parts: string[] = [renderTitleBanner(spec.title, W)];

  const sh = Math.min(44, Math.floor(116 / Math.max(1, sources.length)));
  sources.forEach((s, i) => {
    const y = 34 + i * (sh + 8);
    parts.push(`<rect x="20" y="${y}" width="128" height="${sh}" rx="7" fill="#ECFDF5" stroke="#059669" stroke-width="1.4"/>`);
    parts.push(renderMixedText(84, y + sh * 0.43, s.label.slice(0, 14), '#047857', 10, 'middle', '600'));
    parts.push(renderMixedText(84, y + sh * 0.8, s.value.slice(0, 16), '#059669', 10.5, 'middle', '700'));
  });

  parts.push('<line x1="156" y1="92" x2="198" y2="92" stroke="#334155" stroke-width="2" marker-end="url(#ce-s)"/>');
  parts.push('<text x="177" y="84" text-anchor="middle" font-size="9.8" font-weight="600" fill="#475569">守恒</text>');

  const lh = Math.min(44, Math.floor(116 / Math.max(1, loads.length)));
  loads.forEach((l, i) => {
    const y = 34 + i * (lh + 8);
    const fill = i % 2 === 0 ? '#EFF6FF' : '#FEF2F2';
    const stroke = i % 2 === 0 ? '#2563EB' : '#DC2626';
    parts.push(`<rect x="208" y="${y}" width="132" height="${lh}" rx="7" fill="${fill}" stroke="${stroke}" stroke-width="1.4"/>`);
    parts.push(renderMixedText(274, y + lh * 0.43, l.label.slice(0, 14), stroke, 10, 'middle', '600'));
    parts.push(renderMixedText(274, y + lh * 0.8, l.value.slice(0, 16), stroke, 10.5, 'middle', '700'));
  });

  if (spec.footerNote) {
    parts.push(renderMixedText(180, 176, spec.footerNote.slice(0, 38), '#1E293B', 10.8, 'middle', '600'));
  }

  return wrapSvg(W, H, parts.join('\n'));
}

function wrapSvg(w: number, h: number, body: string): string {
  return (
    `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg" ` +
    `font-family="-apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif">${SVG_DEFS}${body}</svg>`
  );
}

/**
 * Deterministically compiles a structured `circuitSpec` JSON into a crisp textbook-grade
 * electrical circuit or phasor diagram SVG. Never produces mechanics shapes.
 */
export function renderCircuitSpecToSvg(spec: CircuitSpec): string {
  switch (spec.topology) {
    case 'series_loop':
      return renderSeriesLoop(spec);
    case 'parallel_branches':
      return renderParallelBranches(spec);
    case 'thevenin_equiv':
      return renderTheveninEquiv(spec);
    case 'phasor_diagram':
      return renderPhasorDiagram(spec);
    case 'three_phase':
      return renderThreePhase(spec);
    case 'transformer':
      return renderTransformer(spec);
    case 'power_balance':
      return renderPowerBalance(spec);
    default:
      return renderSeriesLoop(spec);
  }
}

const sides = ['left','top','right','bottom'] as const;
const kinds = new Set(['resistor','inductor','capacitor','voltage_source','current_source','impedance','wire']);
const component = (el:CircuitElementSpec) => el && kinds.has(el.kind);
const active = (el:CircuitElementSpec) => component(el) && el.kind !== 'wire';

function drawable(spec:CircuitSpec) {
  switch (spec.topology) {
    case 'series_loop': {
      const parts = sides.map(side=>spec[side]).filter((el):el is CircuitElementSpec=>el !== undefined);
      return parts.every(component) && parts.filter(active).length >= 2;
    }
    case 'parallel_branches':
      return Array.isArray(spec.branches) && spec.branches.length >= 2 && spec.branches.length <= 4 &&
        spec.branches.every(b=>Array.isArray(b?.elements) && b.elements.length <= 2 &&
          b.elements.every(component) && b.elements.some(active));
    case 'phasor_diagram':
      return Array.isArray(spec.phasors) && spec.phasors.length > 0 && spec.phasors.length <= 6 &&
        spec.phasors.every(p=>typeof p?.label === 'string' && p.label.trim() && Number.isFinite(p.angleDeg) &&
          (p.magnitude === undefined || (Number.isFinite(p.magnitude) && p.magnitude > 0)));
    case 'three_phase':
      return ['Y','Y0','Delta'].includes(spec.connection ?? '');
    case 'power_balance':
      return [spec.sources,spec.loads].every(group=>Array.isArray(group) && group.length > 0 && group.length <= 3);
    case 'thevenin_equiv':
    case 'transformer':
      return true;
    default: return false;
  }
}

export function parseAndRenderCircuitSpec(raw: unknown): string | undefined {
  if (!raw || typeof raw !== 'object') return;
  const spec = raw as CircuitSpec;
  try {
    if (!drawable(spec)) return;
    const svg = renderCircuitSpecToSvg(spec);
    return /NaN|Infinity|undefined/.test(svg) ? undefined : svg;
  } catch {
    // Malformed optional AI labels must not prevent the question from opening.
    return;
  }
}

// Reconstruct only the unambiguous single-loop textbook case. Never invent values.
function seriesRlc(text:string) {
  const plain = text.replace(/[\s$\\{}-]/g,'');
  if (!/RLC串联|串联RLC/i.test(plain) || /并联|混联|分支|电流源|互感|耦合|开关|桥式|多回路/.test(plain)) return;
  if (!/电源电压|电压源|[uU](?:\(t\))?=/.test(plain)) return;
  return renderCircuitSpecToSvg({
    topology:'series_loop',title:'RLC 串联电路',
    left:{kind:'voltage_source',label:'u(t)'},top:{kind:'resistor',label:'R'},
    right:{kind:'inductor',label:'L'},bottom:{kind:'capacitor',label:'C'},loopCurrentLabel:'I',
  });
}

export function questionCircuit(raw:unknown, text:string) {
  const spec = raw as CircuitSpec | undefined;
  if (!spec?.topology || spec.topology === 'series_loop') {
    const fallback = seriesRlc(text);
    if (fallback && (!spec || !drawable(spec) || !['resistor','inductor','capacitor','voltage_source'].every(
      kind=>sides.some(side=>spec[side]?.kind === kind)))) return fallback;
  }
  return parseAndRenderCircuitSpec(raw);
}

// Old synced questions contain only SVG, without the original circuitSpec.
export function repairSavedCircuit(svg:string | undefined, text:string) {
  if (!svg) return seriesRlc(text);
  const body = svg.replace(/<defs\b[\s\S]*?<\/defs>/gi,'');
  if (!/<rect\b[^>]*\bx="88"[^>]*\by="64"[^>]*width="184"[^>]*height="112"/.test(body)) return svg;
  if (/<(?:circle|path|polyline|ellipse|polygon)\b/i.test(body) || (body.match(/<rect\b/g)?.length ?? 0)>1) return svg;
  return seriesRlc(text);
}
