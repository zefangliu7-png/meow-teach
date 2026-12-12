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

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderMathLabel(
  x: number,
  y: number,
  raw: string,
  fill = '#1E293B',
  size = 11.5,
  anchor: 'start' | 'middle' | 'end' = 'middle'
): string {
  const cleaned = raw.replace(/\$/g, '').trim();
  if (!cleaned) return '';
  const hasDot = /\\dot\{([A-Za-z])\}/.test(cleaned);
  const stripped = cleaned.replace(/\\dot\{([A-Za-z])\}/g, '$1');
  const dotEl = hasDot
    ? `<circle cx="${anchor === 'middle' ? x : anchor === 'start' ? x + 4.5 : x - 4.5}" cy="${(y - size * 0.92).toFixed(1)}" r="1.35" fill="${fill}"/>`
    : '';
  return (
    `${dotEl}<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}" ` +
    `font-family="Georgia, 'Times New Roman', serif" font-size="${size}" font-weight="600" ` +
    `fill="${fill}" paint-order="stroke" stroke="#FCFCFB" stroke-width="3" stroke-linejoin="round">` +
    `${formatMathTspans(stripped)}</text>`
  );
}

function renderTitleBanner(title?: string, width = 320): string {
  if (!title) return '';
  const safe = escapeXml(title.replace(/\$/g, '').slice(0, 34));
  return `<text x="${(width / 2).toFixed(1)}" y="17" text-anchor="middle" font-size="10.5" font-weight="600" fill="#475569">${safe}</text>`;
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
  const lbl = [el.label, el.value].filter(Boolean).join(' = ').replace(/\s*=\s*$/, '');
  const shortLbl = el.label || el.value || '';
  const valLbl = el.label && el.value ? el.value : '';

  const labelPos = () => {
    if (labelSide === 'left') return { x: cx - 22, y: cy + 3, anchor: 'end' as const };
    if (labelSide === 'right') return { x: cx + 22, y: cy + 3, anchor: 'start' as const };
    if (labelSide === 'top') return { x: cx, y: cy - 16, anchor: 'middle' as const };
    return { x: cx, y: cy + 25, anchor: 'middle' as const };
  };

  if (el.kind === 'resistor' || el.kind === 'impedance') {
    const fill = el.kind === 'impedance' ? '#FEF3C7' : '#EFF6FF';
    const stroke = el.kind === 'impedance' ? '#D97706' : '#1E3A8A';
    if (orientation === 'h') {
      parts.push(`<rect x="${cx - 22}" y="${cy - 8}" width="44" height="16" rx="2" fill="${fill}" stroke="${stroke}" stroke-width="1.7"/>`);
    } else {
      parts.push(`<rect x="${cx - 8}" y="${cy - 20}" width="16" height="40" rx="2" fill="${fill}" stroke="${stroke}" stroke-width="1.7"/>`);
    }
    const p = labelPos();
    parts.push(renderMathLabel(p.x, p.y, lbl || (el.kind === 'impedance' ? 'Z' : 'R'), stroke, 11, p.anchor));
  } else if (el.kind === 'inductor') {
    if (orientation === 'h') {
      parts.push(`<rect x="${cx - 22}" y="${cy - 6}" width="44" height="12" fill="#FCFCFB"/>`);
      parts.push(
        `<path d="M${cx - 22},${cy} C${cx - 22},${cy - 11} ${cx - 8},${cy - 11} ${cx - 8},${cy} ` +
          `C${cx - 8},${cy - 11} ${cx + 6},${cy - 11} ${cx + 6},${cy} ` +
          `C${cx + 6},${cy - 11} ${cx + 22},${cy - 11} ${cx + 22},${cy}" fill="none" stroke="#059669" stroke-width="1.9"/>`
      );
    } else {
      parts.push(`<rect x="${cx - 6}" y="${cy - 20}" width="12" height="40" fill="#FCFCFB"/>`);
      parts.push(
        `<path d="M${cx},${cy - 20} C${cx + 11},${cy - 20} ${cx + 11},${cy - 7} ${cx},${cy - 7} ` +
          `C${cx + 11},${cy - 7} ${cx + 11},${cy + 6} ${cx},${cy + 6} ` +
          `C${cx + 11},${cy + 6} ${cx + 11},${cy + 20} ${cx},${cy + 20}" fill="none" stroke="#059669" stroke-width="1.9"/>`
      );
    }
    const p = labelPos();
    parts.push(renderMathLabel(p.x, p.y, lbl || 'L', '#059669', 11, p.anchor));
  } else if (el.kind === 'capacitor') {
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
    parts.push(renderMathLabel(p.x, p.y, lbl || 'C', '#7C3AED', 11, p.anchor));
  } else if (el.kind === 'voltage_source') {
    parts.push(`<circle cx="${cx}" cy="${cy}" r="14" fill="#ECFDF5" stroke="#059669" stroke-width="1.8"/>`);
    const isFlipped = pol === '-' || pol === 'down' || pol === 'left';
    if (orientation === 'v') {
      parts.push(`<line x1="${cx}" y1="${cy - 14}" x2="${cx}" y2="${cy + 14}" stroke="#059669" stroke-width="1.3"/>`);
      const topSign = isFlipped ? '−' : '+';
      const botSign = isFlipped ? '+' : '−';
      const sx = labelSide === 'left' ? cx - 18 : cx + 18;
      parts.push(`<text x="${sx}" y="${cy - 10}" text-anchor="middle" font-size="12" font-weight="700" fill="#059669">${topSign}</text>`);
      parts.push(`<text x="${sx}" y="${cy + 18}" text-anchor="middle" font-size="12" font-weight="700" fill="#059669">${botSign}</text>`);
    } else {
      parts.push(`<line x1="${cx - 14}" y1="${cy}" x2="${cx + 14}" y2="${cy}" stroke="#059669" stroke-width="1.3"/>`);
      const leftSign = isFlipped ? '−' : '+';
      const rightSign = isFlipped ? '+' : '−';
      parts.push(`<text x="${cx - 18}" y="${cy - 8}" text-anchor="middle" font-size="12" font-weight="700" fill="#059669">${leftSign}</text>`);
      parts.push(`<text x="${cx + 18}" y="${cy - 8}" text-anchor="middle" font-size="12" font-weight="700" fill="#059669">${rightSign}</text>`);
    }
    const p = labelPos();
    const ox = labelSide === 'left' ? p.x - 4 : labelSide === 'right' ? p.x + 4 : p.x;
    parts.push(renderMathLabel(ox, valLbl ? p.y - 5 : p.y, shortLbl || 'E', '#059669', 11.5, p.anchor));
    if (valLbl) {
      parts.push(renderMathLabel(ox, p.y + 9, valLbl, '#047857', 9.8, p.anchor));
    }
  } else if (el.kind === 'current_source') {
    parts.push(`<circle cx="${cx}" cy="${cy}" r="14" fill="#FEF2F2" stroke="#DC2626" stroke-width="1.8"/>`);
    const isFlipped = pol === '-' || pol === 'down' || pol === 'left';
    if (orientation === 'v') {
      parts.push(`<line x1="${cx - 14}" y1="${cy}" x2="${cx + 14}" y2="${cy}" stroke="#DC2626" stroke-width="1.3"/>`);
      const ax = labelSide === 'left' ? cx - 20 : cx + 20;
      const y1 = isFlipped ? cy - 13 : cy + 13;
      const y2 = isFlipped ? cy + 13 : cy - 13;
      parts.push(`<line x1="${ax}" y1="${y1}" x2="${ax}" y2="${y2}" stroke="#DC2626" stroke-width="1.8" marker-end="url(#ce-r)"/>`);
    } else {
      parts.push(`<line x1="${cx}" y1="${cy - 14}" x2="${cx}" y2="${cy + 14}" stroke="#DC2626" stroke-width="1.3"/>`);
      const ay = labelSide === 'top' ? cy - 20 : cy + 20;
      const x1 = isFlipped ? cx + 13 : cx - 13;
      const x2 = isFlipped ? cx - 13 : cx + 13;
      parts.push(`<line x1="${x1}" y1="${ay}" x2="${x2}" y2="${ay}" stroke="#DC2626" stroke-width="1.8" marker-end="url(#ce-r)"/>`);
    }
    const p = labelPos();
    const ox = labelSide === 'left' ? p.x - 6 : labelSide === 'right' ? p.x + 6 : p.x;
    parts.push(renderMathLabel(ox, valLbl ? p.y - 5 : p.y, shortLbl || 'I_S', '#DC2626', 11.5, p.anchor));
    if (valLbl) {
      parts.push(renderMathLabel(ox, p.y + 9, valLbl, '#B91C1C', 9.8, p.anchor));
    }
  }

  return parts.join('\n');
}

function renderSeriesLoop(spec: CircuitSpec): string {
  const parts: string[] = [renderTitleBanner(spec.title, 320)];
  // Main loop rectangle
  parts.push('<rect x="76" y="42" width="168" height="114" fill="none" stroke="#1E293B" stroke-width="1.9"/>');
  parts.push(drawElement(spec.left, 76, 99, 'v', 'left'));
  parts.push(drawElement(spec.top, 160, 42, 'h', 'top'));
  parts.push(drawElement(spec.right, 244, 99, 'v', 'right'));
  parts.push(drawElement(spec.bottom, 160, 156, 'h', 'bottom'));

  if (spec.portLabels) {
    parts.push('<circle cx="76" cy="42" r="3" fill="#1E293B"/>');
    parts.push('<circle cx="76" cy="156" r="3" fill="#1E293B"/>');
    parts.push(renderMathLabel(66, 36, spec.portLabels[0], '#1E293B', 11, 'end'));
    parts.push(renderMathLabel(66, 169, spec.portLabels[1], '#1E293B', 11, 'end'));
  }

  if (spec.portVoltageLabel) {
    parts.push('<line x1="104" y1="54" x2="104" y2="144" stroke="#D97706" stroke-width="1.8" marker-end="url(#ce-a)"/>');
    parts.push(renderMathLabel(112, 103, spec.portVoltageLabel, '#D97706', 11.5, 'start'));
  }

  if (spec.loopCurrentLabel) {
    parts.push('<line x1="196" y1="32" x2="230" y2="32" stroke="#2563EB" stroke-width="1.8" marker-end="url(#ce-b)"/>');
    parts.push(renderMathLabel(213, 27, spec.loopCurrentLabel, '#2563EB', 11, 'middle'));
  }

  return wrapSvg(320, 188, parts.join('\n'));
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

  const parts: string[] = [renderTitleBanner(spec.title, 330)];
  const xStart = 58;
  const xEnd = 278;
  const xs = branches.map((_, i) => xStart + ((xEnd - xStart) * i) / (branches.length - 1));

  parts.push(`<line x1="${xStart}" y1="38" x2="${xEnd}" y2="38" stroke="#1E293B" stroke-width="1.9"/>`);
  parts.push(`<line x1="${xStart}" y1="154" x2="${xEnd}" y2="154" stroke="#1E293B" stroke-width="1.9"/>`);

  branches.forEach((b, idx) => {
    const x = xs[idx];
    parts.push(`<line x1="${x}" y1="38" x2="${x}" y2="154" stroke="#1E293B" stroke-width="1.8"/>`);
    if (idx > 0 && idx < branches.length - 1) {
      parts.push(`<circle cx="${x}" cy="38" r="2.6" fill="#1E293B"/>`);
      parts.push(`<circle cx="${x}" cy="154" r="2.6" fill="#1E293B"/>`);
    }
    const els = (b.elements ?? []).slice(0, 2);
    const side: 'left' | 'right' = idx === 0 ? 'left' : 'right';
    if (els.length === 1) {
      parts.push(drawElement(els[0], x, 96, 'v', side));
    } else if (els.length === 2) {
      parts.push(drawElement(els[0], x, 70, 'v', side));
      parts.push(drawElement(els[1], x, 122, 'v', side));
    }
    if (b.currentLabel) {
      const ax = idx === branches.length - 1 ? x + 15 : x - 14;
      const y1 = b.currentDir === 'up' ? 62 : 44;
      const y2 = b.currentDir === 'up' ? 44 : 62;
      parts.push(`<line x1="${ax}" y1="${y1}" x2="${ax}" y2="${y2}" stroke="#2563EB" stroke-width="1.6" marker-end="url(#ce-b)"/>`);
      parts.push(renderMathLabel(ax + (idx === branches.length - 1 ? 6 : -6), 55, b.currentLabel, '#2563EB', 10, idx === branches.length - 1 ? 'start' : 'end'));
    }
  });

  if (spec.totalCurrentLabel) {
    parts.push(`<line x1="${xStart + 14}" y1="29" x2="${xStart + 46}" y2="29" stroke="#DC2626" stroke-width="1.8" marker-end="url(#ce-r)"/>`);
    parts.push(renderMathLabel(xStart + 30, 24, spec.totalCurrentLabel, '#DC2626', 10.5, 'middle'));
  }

  return wrapSvg(330, 182, parts.join('\n'));
}

function renderTheveninEquiv(spec: CircuitSpec): string {
  const parts: string[] = [renderTitleBanner(spec.title, 320)];
  parts.push('<rect x="26" y="30" width="136" height="132" rx="8" fill="#F8FAFC" stroke="#059669" stroke-width="1.3" stroke-dasharray="5 3"/>');
  parts.push('<text x="94" y="45" text-anchor="middle" font-size="9.8" font-weight="600" fill="#059669">戴维南等效电源</text>');
  parts.push('<line x1="76" y1="54" x2="236" y2="54" stroke="#1E293B" stroke-width="1.9"/>');
  parts.push('<line x1="76" y1="146" x2="236" y2="146" stroke="#1E293B" stroke-width="1.9"/>');
  parts.push('<line x1="76" y1="54" x2="76" y2="146" stroke="#1E293B" stroke-width="1.9"/>');
  parts.push('<line x1="236" y1="54" x2="236" y2="146" stroke="#1E293B" stroke-width="1.9"/>');

  parts.push(drawElement({ kind: 'resistor', label: spec.rdLabel || 'R_d' }, 76, 76, 'v', 'right'));
  parts.push(drawElement({ kind: 'voltage_source', label: spec.edLabel || 'E_d', polarity: '+' }, 76, 122, 'v', 'right'));
  parts.push(drawElement({ kind: 'impedance', label: spec.loadLabel || 'R_L' }, 236, 100, 'v', 'left'));

  // Port terminals A, B
  parts.push('<circle cx="162" cy="54" r="3" fill="#DC2626"/>');
  parts.push('<circle cx="162" cy="146" r="3" fill="#DC2626"/>');
  parts.push(renderMathLabel(162, 46, 'A', '#DC2626', 11, 'middle'));
  parts.push(renderMathLabel(162, 162, 'B', '#DC2626', 11, 'middle'));

  if (spec.loadCurrentLabel) {
    parts.push('<line x1="176" y1="44" x2="212" y2="44" stroke="#2563EB" stroke-width="1.8" marker-end="url(#ce-b)"/>');
    parts.push(renderMathLabel(194, 38, spec.loadCurrentLabel, '#2563EB', 11, 'middle'));
  }
  if (spec.loadVoltageLabel) {
    parts.push('<line x1="260" y1="62" x2="260" y2="138" stroke="#DC2626" stroke-width="1.8" marker-end="url(#ce-r)"/>');
    parts.push(renderMathLabel(270, 104, spec.loadVoltageLabel, '#DC2626', 11.5, 'start'));
  }

  return wrapSvg(320, 180, parts.join('\n'));
}

function renderPhasorDiagram(spec: CircuitSpec): string {
  const phasors = (spec.phasors ?? []).slice(0, 6);
  const parts: string[] = [renderTitleBanner(spec.title, 320)];
  const ox = spec.semicircle ? 70 : 128;
  const oy = spec.semicircle ? 142 : 104;
  const maxR = spec.semicircle ? 168 : 76;

  // Light coordinate axes
  parts.push(`<line x1="28" y1="${oy}" x2="294" y2="${oy}" stroke="#CBD5E1" stroke-width="1" stroke-dasharray="3 3"/>`);
  parts.push(`<line x1="${ox}" y1="26" x2="${ox}" y2="174" stroke="#CBD5E1" stroke-width="1" stroke-dasharray="3 3"/>`);

  if (spec.semicircle) {
    const r = maxR / 2;
    parts.push(`<path d="M${ox},${oy} A${r},${r} 0 0,1 ${ox + maxR},${oy}" fill="#ECFDF5" fill-opacity="0.35" stroke="#64748B" stroke-width="1.4" stroke-dasharray="4 3"/>`);
  }

  const endpoints: Array<{ x: number; y: number }> = [];
  phasors.forEach((p, idx) => {
    const mag = Math.max(0.25, Math.min(1.0, p.magnitude ?? 0.85)) * maxR;
    const rad = (p.angleDeg * Math.PI) / 180;
    const start =
      typeof p.fromIndex === 'number' && endpoints[p.fromIndex]
        ? endpoints[p.fromIndex]
        : { x: ox, y: oy };
    const ex = start.x + mag * Math.cos(rad);
    const ey = start.y - mag * Math.sin(rad);
    endpoints.push({ x: ex, y: ey });

    const colorKey = p.color ?? (['blue', 'red', 'green', 'purple', 'amber', 'slate'][idx % 6] as string);
    const stroke = COLORS[colorKey] ?? '#2563EB';
    const dash = p.dashed ? ' stroke-dasharray="4 3"' : '';
    parts.push(
      `<line x1="${start.x.toFixed(1)}" y1="${start.y.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" ` +
        `stroke="${stroke}" stroke-width="2.2"${dash} marker-end="${markerId(colorKey)}"/>`
    );

    // Smart outward label offset to prevent overlaps
    const lx = ex + 14 * Math.cos(rad);
    const ly = ey - 14 * Math.sin(rad) + (Math.sin(rad) < -0.2 ? 6 : 2);
    const anchor: 'start' | 'middle' | 'end' =
      Math.cos(rad) > 0.25 ? 'start' : Math.cos(rad) < -0.25 ? 'end' : 'middle';
    parts.push(renderMathLabel(lx, ly, p.label, stroke, 11.5, anchor));
  });

  // Optional angle arcs
  (spec.angleArcs ?? []).slice(0, 3).forEach((arc, i) => {
    const r = 24 + i * 10;
    const a1 = (arc.fromDeg * Math.PI) / 180;
    const a2 = (arc.toDeg * Math.PI) / 180;
    const x1 = ox + r * Math.cos(a1);
    const y1 = oy - r * Math.sin(a1);
    const x2 = ox + r * Math.cos(a2);
    const y2 = oy - r * Math.sin(a2);
    const sweep = arc.toDeg > arc.fromDeg ? 0 : 1;
    parts.push(`<path d="M${x1.toFixed(1)},${y1.toFixed(1)} A${r},${r} 0 0,${sweep} ${x2.toFixed(1)},${y2.toFixed(1)}" fill="none" stroke="#D97706" stroke-width="1.3"/>`);
    const mid = ((arc.fromDeg + arc.toDeg) / 2) * (Math.PI / 180);
    parts.push(renderMathLabel(ox + (r + 12) * Math.cos(mid), oy - (r + 12) * Math.sin(mid) + 3, arc.label, '#D97706', 10, 'middle'));
  });

  parts.push(`<circle cx="${ox}" cy="${oy}" r="2.8" fill="#1E293B"/>`);
  return wrapSvg(320, 188, parts.join('\n'));
}

function renderThreePhase(spec: CircuitSpec): string {
  const conn = spec.connection ?? 'Y0';
  const labels = spec.phaseLabels ?? ['Z_1', 'Z_2', 'Z_3'];
  const parts: string[] = [renderTitleBanner(spec.title, 320)];

  const lineColors = ['#DC2626', '#059669', '#2563EB'];
  const lineNames = ['L_1', 'L_2', 'L_3'];
  const ys = [36, 74, 112];

  ys.forEach((y, i) => {
    parts.push(`<line x1="36" y1="${y}" x2="${conn === 'Delta' ? 236 : 164 + i * 38}" y2="${y}" stroke="${lineColors[i]}" stroke-width="1.8"/>`);
    parts.push(renderMathLabel(20, y + 4, lineNames[i], lineColors[i], 10.5, 'middle'));
  });

  if (conn === 'Delta') {
    parts.push('<polygon points="210,56 176,138 244,138" fill="#FEF3C7" fill-opacity="0.4" stroke="#D97706" stroke-width="1.9"/>');
    parts.push('<line x1="210" y1="36" x2="210" y2="56" stroke="#DC2626" stroke-width="1.6"/>');
    parts.push('<line x1="176" y1="74" x2="176" y2="138" stroke="#059669" stroke-width="1.6"/>');
    parts.push('<line x1="244" y1="112" x2="244" y2="138" stroke="#2563EB" stroke-width="1.6"/>');
    parts.push(renderMathLabel(210, 126, labels[0], '#D97706', 11, 'middle'));
    parts.push(renderMathLabel(210, 160, spec.lineVoltageLabel || 'Δ 联结: U_p = U_l', '#475569', 10, 'middle'));
  } else {
    // Y or Y0
    const ny = 150;
    if (conn === 'Y0') {
      parts.push(`<line x1="36" y1="${ny}" x2="240" y2="${ny}" stroke="#334155" stroke-width="1.8" stroke-dasharray="6 3"/>`);
      parts.push(renderMathLabel(20, ny + 4, 'N', '#334155', 10.5, 'middle'));
      if (spec.neutralBroken) {
        parts.push(`<line x1="92" y1="${ny - 7}" x2="106" y2="${ny + 7}" stroke="#DC2626" stroke-width="2.2"/>`);
        parts.push(`<line x1="106" y1="${ny - 7}" x2="92" y2="${ny + 7}" stroke="#DC2626" stroke-width="2.2"/>`);
        parts.push('<text x="99" y="170" text-anchor="middle" font-size="9.5" font-weight="600" fill="#DC2626">中线断开</text>');
      }
    } else {
      parts.push(`<line x1="164" y1="${ny}" x2="240" y2="${ny}" stroke="#334155" stroke-width="1.8"/>`);
    }
    [0, 1, 2].forEach((i) => {
      const x = 164 + i * 38;
      parts.push(`<line x1="${x}" y1="${ys[i]}" x2="${x}" y2="${ny}" stroke="${lineColors[i]}" stroke-width="1.6"/>`);
      parts.push(`<rect x="${x - 6}" y="${ny - 34}" width="12" height="24" rx="1" fill="#EFF6FF" stroke="${lineColors[i]}" stroke-width="1.5"/>`);
      parts.push(renderMathLabel(x, ny - 39, labels[i], lineColors[i], 9.8, 'middle'));
    });
    parts.push(`<circle cx="202" cy="${ny}" r="3.2" fill="#334155"/>`);
    parts.push(renderMathLabel(202, 170, "N'", '#334155', 10.5, 'middle'));
  }

  return wrapSvg(320, 182, parts.join('\n'));
}

function renderTransformer(spec: CircuitSpec): string {
  const parts: string[] = [renderTitleBanner(spec.title, 320)];
  parts.push('<line x1="34" y1="42" x2="118" y2="42" stroke="#1E293B" stroke-width="1.8"/>');
  parts.push('<line x1="34" y1="146" x2="118" y2="146" stroke="#1E293B" stroke-width="1.8"/>');
  parts.push('<line x1="34" y1="42" x2="34" y2="146" stroke="#1E293B" stroke-width="1.8"/>');
  parts.push(drawElement({ kind: 'resistor', label: spec.r0Label || 'R_0' }, 34, 68, 'v', 'right'));
  parts.push(drawElement({ kind: 'voltage_source', label: spec.sourceLabel || 'E' }, 34, 118, 'v', 'right'));

  // Primary coil
  parts.push('<path d="M118,42 L118,58 C128,58 128,70 118,70 C128,70 128,82 118,82 C128,82 128,94 118,94 C128,94 128,106 118,106 L118,146" fill="none" stroke="#1E3A8A" stroke-width="2"/>');
  parts.push('<circle cx="110" cy="54" r="3" fill="#DC2626"/>');
  parts.push(renderMathLabel(104, 96, spec.n1Label || 'N_1', '#1E3A8A', 11, 'end'));

  // Iron core
  parts.push('<line x1="138" y1="50" x2="138" y2="136" stroke="#334155" stroke-width="2.2"/>');
  parts.push('<line x1="146" y1="50" x2="146" y2="136" stroke="#334155" stroke-width="2.2"/>');

  // Secondary coil
  parts.push('<path d="M166,42 L166,58 C156,58 156,70 166,70 C156,70 156,82 166,82 C156,82 156,94 166,94 C156,94 156,106 166,106 L166,146" fill="none" stroke="#D97706" stroke-width="2"/>');
  parts.push('<circle cx="174" cy="54" r="3" fill="#DC2626"/>');
  parts.push(renderMathLabel(180, 96, spec.n2Label || 'N_2', '#D97706', 11, 'start'));

  // Secondary load
  parts.push('<line x1="166" y1="42" x2="232" y2="42" stroke="#1E293B" stroke-width="1.8"/>');
  parts.push('<line x1="166" y1="146" x2="232" y2="146" stroke="#1E293B" stroke-width="1.8"/>');
  parts.push('<line x1="232" y1="42" x2="232" y2="146" stroke="#1E293B" stroke-width="1.8"/>');
  parts.push(drawElement({ kind: 'impedance', label: spec.secondaryLoadLabel || 'R_L' }, 232, 94, 'v', 'right'));

  if (spec.reflectedLabel) {
    parts.push(`<text x="160" y="170" text-anchor="middle" font-size="10.5" font-weight="600" fill="#059669">${escapeXml(spec.reflectedLabel.replace(/\$/g, ''))}</text>`);
  }

  return wrapSvg(320, 182, parts.join('\n'));
}

function renderPowerBalance(spec: CircuitSpec): string {
  const sources = (spec.sources ?? [{ label: '电源发出', value: 'P_发' }]).slice(0, 3);
  const loads = (spec.loads ?? [{ label: '负载吸收', value: 'P_吸' }]).slice(0, 3);
  const parts: string[] = [renderTitleBanner(spec.title, 320)];

  // Left column: sources (green)
  const sh = Math.min(42, Math.floor(110 / Math.max(1, sources.length)));
  sources.forEach((s, i) => {
    const y = 32 + i * (sh + 8);
    parts.push(`<rect x="18" y="${y}" width="114" height="${sh}" rx="7" fill="#ECFDF5" stroke="#059669" stroke-width="1.4"/>`);
    parts.push(`<text x="75" y="${y + sh * 0.44}" text-anchor="middle" font-size="10" font-weight="600" fill="#047857">${escapeXml(s.label.replace(/\$/g, '').slice(0, 14))}</text>`);
    parts.push(`<text x="75" y="${y + sh * 0.8}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#059669">${escapeXml(s.value.replace(/\$/g, '').slice(0, 16))}</text>`);
  });

  // Middle flow arrow
  parts.push('<line x1="138" y1="88" x2="176" y2="88" stroke="#334155" stroke-width="2" marker-end="url(#ce-s)"/>');
  parts.push('<text x="157" y="80" text-anchor="middle" font-size="9.5" font-weight="600" fill="#475569">守恒</text>');

  // Right column: loads (blue/red)
  const lh = Math.min(42, Math.floor(110 / Math.max(1, loads.length)));
  loads.forEach((l, i) => {
    const y = 32 + i * (lh + 8);
    const fill = i % 2 === 0 ? '#EFF6FF' : '#FEF2F2';
    const stroke = i % 2 === 0 ? '#2563EB' : '#DC2626';
    parts.push(`<rect x="186" y="${y}" width="116" height="${lh}" rx="7" fill="${fill}" stroke="${stroke}" stroke-width="1.4"/>`);
    parts.push(`<text x="244" y="${y + lh * 0.44}" text-anchor="middle" font-size="10" font-weight="600" fill="${stroke}">${escapeXml(l.label.replace(/\$/g, '').slice(0, 14))}</text>`);
    parts.push(`<text x="244" y="${y + lh * 0.8}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${stroke}">${escapeXml(l.value.replace(/\$/g, '').slice(0, 16))}</text>`);
  });

  if (spec.footerNote) {
    parts.push(`<text x="160" y="166" text-anchor="middle" font-size="10.5" font-weight="600" fill="#1E293B">${escapeXml(spec.footerNote.replace(/\$/g, '').slice(0, 38))}</text>`);
  }

  return wrapSvg(320, 180, parts.join('\n'));
}

function wrapSvg(w: number, h: number, body: string): string {
  return (
    `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg" ` +
    `font-family="-apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif">${SVG_DEFS}${body}</svg>`
  );
}

const VALID_TOPOLOGIES: CircuitTopology[] = [
  'series_loop',
  'parallel_branches',
  'thevenin_equiv',
  'phasor_diagram',
  'three_phase',
  'transformer',
  'power_balance',
];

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

export function parseAndRenderCircuitSpec(raw: unknown): string | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const topology =
    typeof obj.topology === 'string' && VALID_TOPOLOGIES.includes(obj.topology as CircuitTopology)
      ? (obj.topology as CircuitTopology)
      : undefined;
  if (!topology) return undefined;
  return renderCircuitSpecToSvg(obj as unknown as CircuitSpec);
}
