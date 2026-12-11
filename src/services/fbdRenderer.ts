import type { ForceColorKind } from '../types';

export type FbdBodyType =
  | 'block'
  | 'cart'
  | 'cylinder'
  | 'pulley'
  | 'disk'
  | 'rod'
  | 'pendulum'
  | 'incline'
  | 'system';

export type FbdAnchor =
  | 'center'
  | 'top'
  | 'bottom'
  | 'left'
  | 'right'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'hinge';

export type FbdDirection =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'up-left'
  | 'up-right'
  | 'down-left'
  | 'down-right'
  | 'slope-up'
  | 'slope-down'
  | 'normal-out'
  | 'normal-in';

export interface FbdForceSpec {
  /** Symbol in simple math notation, e.g. "F_f'", "N_1", "m_1 g", "a_C", "a_{AC}^\\tau" */
  label: string;
  kind: ForceColorKind;
  at: FbdAnchor;
  dir: FbdDirection;
  /** Optional angle override in degrees (0 = right, 90 = down, -90 = up, 180 = left) */
  angleDeg?: number;
  /** Dashed arrow (used for acceleration, velocity, inertia force) */
  dashed?: boolean;
  /** Optional relative length multiplier (0.7 - 1.3) */
  scale?: number;
}

export interface FbdRotationSpec {
  label: string;
  dir: 'cw' | 'ccw';
  kind?: ForceColorKind;
  dashed?: boolean;
}

export interface FbdSpec {
  /** Concise header shown at top-left, e.g. "隔离体 · 均质圆柱 m₁" */
  caption: string;
  body: {
    type: FbdBodyType;
    /** Label drawn inside/near the body, e.g. "M", "m_1", "AB" */
    label: string;
    /** Optional secondary label for system envelope, e.g. "m" on top of "M" */
    subBodyLabel?: string;
    /** Optional ground/surface line */
    ground?: boolean;
    /** Optional hinge location for disk/rod/pulley */
    hingeAt?: 'center' | 'top' | 'left' | 'right';
    /** Optional angle label for incline/pendulum, e.g. "θ" */
    angleLabel?: string;
  };
  forces: FbdForceSpec[];
  rotations?: FbdRotationSpec[];
}

const COLORS: Record<ForceColorKind, string> = {
  gravity: '#2563EB',
  normal: '#059669',
  tension: '#D97706',
  friction: '#7C3AED',
  external: '#DC2626',
  inertia: '#E11D48',
  motion: '#0891B2',
};

const MARKER_ID: Record<ForceColorKind, string> = {
  gravity: 'fbd-arr-g',
  normal: 'fbd-arr-n',
  tension: 'fbd-arr-t',
  friction: 'fbd-arr-f',
  external: 'fbd-arr-e',
  inertia: 'fbd-arr-i',
  motion: 'fbd-arr-m',
};

const DEFS = `<defs>
  <marker id="fbd-arr-g" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill="#2563EB"/></marker>
  <marker id="fbd-arr-n" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill="#059669"/></marker>
  <marker id="fbd-arr-t" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill="#D97706"/></marker>
  <marker id="fbd-arr-f" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill="#7C3AED"/></marker>
  <marker id="fbd-arr-e" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill="#DC2626"/></marker>
  <marker id="fbd-arr-i" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill="#E11D48"/></marker>
  <marker id="fbd-arr-m" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill="#0891B2"/></marker>
  <pattern id="fbd-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <line x1="0" y1="0" x2="0" y2="8" stroke="#94A3B8" stroke-width="1.2"/>
  </pattern>
</defs>`;

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function replaceGreekLatex(raw: string): string {
  return raw
    .replace(/^\$+|\$+$/g, '')
    .replace(/[↑↓→←↗↘↖↙]/g, '')
    .replace(/\\alpha/g, 'α')
    .replace(/\\beta/g, 'β')
    .replace(/\\gamma/g, 'γ')
    .replace(/\\theta/g, 'θ')
    .replace(/\\varphi/g, 'φ')
    .replace(/\\phi/g, 'φ')
    .replace(/\\omega/g, 'ω')
    .replace(/\\tau/g, 'τ')
    .replace(/\\mu/g, 'μ')
    .replace(/\\delta/g, 'δ')
    .replace(/\\Delta/g, 'Δ')
    .replace(/\\cdot/g, '·')
    .replace(/\\times/g, '×')
    .replace(/'/g, '′')
    .trim();
}

/**
 * Converts a math-like symbol string such as "F_f'", "N_1'", "m_1 g", "a_{AC}^\\tau",
 * "I_{Ox}", "\\alpha_1" into crisp SVG <tspan> elements with true subscripts & superscripts.
 */
export function formatMathTspans(rawLabel: string, size = 13.5): string {
  const cleaned = replaceGreekLatex(rawLabel);
  if (!cleaned) return '';

  const subSize = (size * 0.68).toFixed(1);
  const supSize = (size * 0.65).toFixed(1);

  let out = '';
  let i = 0;

  while (i < cleaned.length) {
    const ch = cleaned[i];
    if (ch === '_' || ch === '^') {
      const isSub = ch === '_';
      i += 1;
      let token = '';
      if (cleaned[i] === '{') {
        const end = cleaned.indexOf('}', i + 1);
        if (end !== -1) {
          token = cleaned.slice(i + 1, end);
          i = end + 1;
        } else {
          token = cleaned.slice(i + 1);
          i = cleaned.length;
        }
      } else if (i < cleaned.length) {
        // Consume contiguous alphanumerics for simple subscripts like F_s0 or I_Ox
        const m = cleaned.slice(i).match(/^[a-zA-Z0-9′]+/);
        if (m) {
          token = m[0];
          i += token.length;
        } else {
          token = cleaned[i];
          i += 1;
        }
      }
      const dy = isSub ? '3.8' : '-5.0';
      const revDy = isSub ? '-3.8' : '5.0';
      const fs = isSub ? subSize : supSize;
      const italicAttr = /^[a-zA-Z]+$/.test(token) ? ' font-style="italic"' : ' font-style="normal"';
      out += `<tspan dy="${dy}" font-size="${fs}"${italicAttr}>${escapeXml(token)}</tspan><tspan dy="${revDy}"></tspan>`;
      continue;
    }

    // Group contiguous plain characters
    let chunk = '';
    while (i < cleaned.length && cleaned[i] !== '_' && cleaned[i] !== '^') {
      chunk += cleaned[i];
      i += 1;
    }
    const isAsciiVars = /^[a-zA-Zα-ωΑ-Ω′\s]+$/.test(chunk);
    const fontStyle = isAsciiVars ? ' font-style="italic"' : ' font-style="normal"';
    out += `<tspan${fontStyle}>${escapeXml(chunk)}</tspan>`;
  }

  return out;
}

function renderMathText(
  x: number,
  y: number,
  label: string,
  color: string,
  anchor: 'start' | 'middle' | 'end' = 'start',
  size = 13.5
): string {
  return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}" font-family="Georgia, 'Times New Roman', serif" font-size="${size}" font-weight="600" fill="${color}" paint-order="stroke" stroke="#FCFCFB" stroke-width="3.6" stroke-linejoin="round">${formatMathTspans(label, size)}</text>`;
}

function dirToAngleRad(dir: FbdDirection, angleDeg?: number): number {
  if (typeof angleDeg === 'number' && Number.isFinite(angleDeg)) {
    return (angleDeg * Math.PI) / 180;
  }
  const map: Record<FbdDirection, number> = {
    right: 0,
    'down-right': 45,
    down: 90,
    'down-left': 135,
    left: 180,
    'up-left': -135,
    up: -90,
    'up-right': -45,
    'slope-up': -25.6,
    'slope-down': 154.4,
    'normal-out': -115.6,
    'normal-in': 64.4,
  };
  return ((map[dir] ?? 0) * Math.PI) / 180;
}

interface AnchorMap {
  center: [number, number];
  top: [number, number];
  bottom: [number, number];
  left: [number, number];
  right: [number, number];
  'top-left': [number, number];
  'top-right': [number, number];
  'bottom-left': [number, number];
  'bottom-right': [number, number];
  hinge: [number, number];
}

function buildBodyGeometry(body: FbdSpec['body']): { svg: string; anchors: AnchorMap; radius: number } {
  const cx = 160;
  const cy = 112;
  const labelSvg = renderMathText(cx, cy + 5, body.label || '', '#1E293B', 'middle', 13.5);

  if (body.type === 'cylinder' || body.type === 'disk' || body.type === 'pulley') {
    const r = body.type === 'pulley' ? 36 : 44;
    const fill = body.type === 'pulley' ? '#E0E7FF' : '#FEF3C7';
    const stroke = body.type === 'pulley' ? '#3730A3' : '#78350F';
    const hingePos: [number, number] =
      body.hingeAt === 'top' ? [cx, cy - r] : [cx, cy];

    const parts: string[] = [];
    if (body.ground) {
      parts.push(`<line x1="42" y1="${cy + r}" x2="278" y2="${cy + r}" stroke="#94A3B8" stroke-width="1.8"/>`);
    }
    parts.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="2.4"/>`);
    parts.push(`<circle cx="${cx}" cy="${cy}" r="3.2" fill="#1E293B"/>`);
    if (body.hingeAt === 'top') {
      parts.push(`<circle cx="${cx}" cy="${cy - r}" r="4" fill="#059669"/>`);
    }
    parts.push(renderMathText(cx - 12, cy - 8, body.label || 'C', '#1E293B', 'end', 12.5));

    const d = r * 0.707;
    return {
      svg: parts.join(''),
      radius: r,
      anchors: {
        center: [cx, cy],
        top: [cx, cy - r],
        bottom: [cx, cy + r],
        left: [cx - r, cy],
        right: [cx + r, cy],
        'top-left': [cx - d, cy - d],
        'top-right': [cx + d, cy - d],
        'bottom-left': [cx - d, cy + d],
        'bottom-right': [cx + d, cy + d],
        hinge: hingePos,
      },
    };
  }

  if (body.type === 'rod') {
    const halfW = 78;
    const parts: string[] = [
      `<rect x="${cx - halfW}" y="${cy - 5}" width="${halfW * 2}" height="10" rx="5" fill="#FEF3C7" stroke="#78350F" stroke-width="2.2"/>`,
      `<circle cx="${cx - halfW + 5}" cy="${cy}" r="3" fill="#78350F"/>`,
      `<circle cx="${cx}" cy="${cy}" r="3.4" fill="#1E293B"/>`,
      `<circle cx="${cx + halfW - 5}" cy="${cy}" r="3" fill="#78350F"/>`,
      renderMathText(cx, cy - 12, body.label || 'AB', '#1E293B', 'middle', 12),
    ];
    const hingePos: [number, number] =
      body.hingeAt === 'left'
        ? [cx - halfW + 5, cy]
        : body.hingeAt === 'right'
          ? [cx + halfW - 5, cy]
          : [cx, cy];
    return {
      svg: parts.join(''),
      radius: 42,
      anchors: {
        center: [cx, cy],
        top: [cx, cy - 5],
        bottom: [cx, cy + 5],
        left: [cx - halfW + 5, cy],
        right: [cx + halfW - 5, cy],
        'top-left': [cx - halfW + 5, cy - 5],
        'top-right': [cx + halfW - 5, cy - 5],
        'bottom-left': [cx - halfW + 5, cy + 5],
        'bottom-right': [cx + halfW - 5, cy + 5],
        hinge: hingePos,
      },
    };
  }

  if (body.type === 'pendulum') {
    const ox = 136;
    const oy = 40;
    const bx = 192;
    const by = 130;
    const parts: string[] = [
      `<line x1="94" y1="${oy}" x2="178" y2="${oy}" stroke="#334155" stroke-width="2.4"/>`,
      `<circle cx="${ox}" cy="${oy}" r="3.6" fill="#1E293B"/>`,
      `<line x1="${ox}" y1="${oy}" x2="${ox}" y2="178" stroke="#94A3B8" stroke-width="1.2" stroke-dasharray="4 3"/>`,
      `<line x1="${ox}" y1="${oy}" x2="${bx}" y2="${by}" stroke="#D97706" stroke-width="2.2" stroke-dasharray="5 2.5"/>`,
      `<circle cx="${bx}" cy="${by}" r="12" fill="#FEF3C7" stroke="#78350F" stroke-width="2.2"/>`,
      renderMathText(bx, by + 4, body.label || 'm', '#78350F', 'middle', 12),
    ];
    if (body.angleLabel) {
      parts.push(`<path d="M ${ox} ${oy + 42} A 42 42 0 0 0 ${ox + 22} ${oy + 36}" fill="none" stroke="#64748B" stroke-width="1.4"/>`);
      parts.push(renderMathText(ox + 12, oy + 56, body.angleLabel, '#334155', 'middle', 12));
    }
    return {
      svg: parts.join(''),
      radius: 24,
      anchors: {
        center: [bx, by],
        top: [bx, by - 12],
        bottom: [bx, by + 12],
        left: [bx - 12, by],
        right: [bx + 12, by],
        'top-left': [bx - 9, by - 9],
        'top-right': [bx + 9, by - 9],
        'bottom-left': [bx - 9, by + 9],
        'bottom-right': [bx + 9, by + 9],
        hinge: [ox, oy],
      },
    };
  }

  if (body.type === 'incline') {
    const parts: string[] = [
      `<polygon points="56,174 264,174 264,74" fill="#F1F5F9" stroke="#64748B" stroke-width="1.8"/>`,
      `<g transform="translate(162,112) rotate(-25.6)">`,
      `<rect x="-24" y="-16" width="48" height="32" rx="4" fill="#FEF3C7" stroke="#78350F" stroke-width="2.2"/>`,
      `</g>`,
      renderMathText(162, 116, body.label || 'm', '#78350F', 'middle', 13),
    ];
    if (body.angleLabel) {
      parts.push(renderMathText(104, 166, body.angleLabel, '#475569', 'middle', 12));
    }
    return {
      svg: parts.join(''),
      radius: 30,
      anchors: {
        center: [162, 112],
        top: [155, 96],
        bottom: [169, 128],
        left: [140, 122],
        right: [184, 102],
        'top-left': [142, 104],
        'top-right': [178, 92],
        'bottom-left': [150, 134],
        'bottom-right': [186, 120],
        hinge: [162, 112],
      },
    };
  }

  if (body.type === 'system') {
    const parts: string[] = [
      `<rect x="64" y="42" width="184" height="124" rx="12" fill="#F8FAFC" stroke="#2563EB" stroke-width="1.6" stroke-dasharray="6 4"/>`,
      `<rect x="94" y="114" width="124" height="28" rx="5" fill="#E2E8F0" stroke="#334155" stroke-width="2"/>`,
      renderMathText(156, 133, body.label || 'M', '#1E293B', 'middle', 13),
    ];
    if (body.subBodyLabel) {
      parts.push(`<circle cx="156" cy="90" r="22" fill="#FEF3C7" stroke="#78350F" stroke-width="1.9"/>`);
      parts.push(renderMathText(156, 95, body.subBodyLabel, '#78350F', 'middle', 12.5));
    }
    return {
      svg: parts.join(''),
      radius: 48,
      anchors: {
        center: [156, 112],
        top: [156, 68],
        bottom: [156, 142],
        left: [94, 128],
        right: [218, 128],
        'top-left': [94, 80],
        'top-right': [218, 80],
        'bottom-left': [116, 142],
        'bottom-right': [196, 142],
        hinge: [156, 112],
      },
    };
  }

  // Default: block or cart
  const isCart = body.type === 'cart';
  const hw = isCart ? 66 : 38;
  const hh = isCart ? 18 : 26;
  const parts: string[] = [];
  if (body.ground) {
    parts.push(`<line x1="40" y1="${cy + hh + (isCart ? 9 : 0)}" x2="280" y2="${cy + hh + (isCart ? 9 : 0)}" stroke="#94A3B8" stroke-width="1.6"/>`);
  }
  parts.push(`<rect x="${cx - hw}" y="${cy - hh}" width="${hw * 2}" height="${hh * 2}" rx="6" fill="#E2E8F0" stroke="#334155" stroke-width="2.2"/>`);
  if (isCart) {
    parts.push(`<circle cx="${cx - hw + 22}" cy="${cy + hh + 5}" r="4.5" fill="#64748B"/>`);
    parts.push(`<circle cx="${cx + hw - 22}" cy="${cy + hh + 5}" r="4.5" fill="#64748B"/>`);
  }
  parts.push(labelSvg);

  return {
    svg: parts.join(''),
    radius: hh + 8,
    anchors: {
      center: [cx, cy],
      top: [cx, cy - hh],
      bottom: [cx, cy + hh],
      left: [cx - hw, cy],
      right: [cx + hw, cy],
      'top-left': [cx - hw, cy - hh],
      'top-right': [cx + hw, cy - hh],
      'bottom-left': [cx - hw, cy + hh],
      'bottom-right': [cx + hw, cy + hh],
      hinge: [cx, cy],
    },
  };
}

/**
 * Deterministically compiles a structured declarative FbdSpec JSON into a
 * textbook-publication-grade SVG Free-Body Diagram with true <tspan> subscripts,
 * clean vector attachment, anti-collision offsets, and white label halos.
 */
export function renderFbdSpecToSvg(spec: FbdSpec): string {
  const W = 320;
  const H = 220;
  const { svg: bodySvg, anchors, radius } = buildBodyGeometry(spec.body);

  const parts: string[] = [];

  // Top-left caption
  if (spec.caption) {
    const captionColor = spec.body.type === 'system' ? '#2563EB' : '#B45309';
    parts.push(
      `<text x="16" y="20" font-size="10.5" font-weight="600" fill="${captionColor}" paint-order="stroke" stroke="#FCFCFB" stroke-width="3">${escapeXml(spec.caption)}</text>`
    );
  }

  parts.push(bodySvg);

  // Track anchor+direction usage to avoid two vertical arrows (e.g. mg and N) overlapping
  const verticalDownCount = spec.forces.filter((f) => f.dir === 'down' && (f.at === 'center' || f.at === 'bottom')).length;
  const verticalUpCount = spec.forces.filter((f) => f.dir === 'up' && (f.at === 'center' || f.at === 'bottom')).length;
  const needVerticalSplit = verticalDownCount > 0 && verticalUpCount > 0;

  spec.forces.forEach((force) => {
    const basePt = anchors[force.at] ?? anchors.center;
    let [x1, y1] = basePt;

    const rad = dirToAngleRad(force.dir, force.angleDeg);
    const len = Math.round(52 * Math.max(0.65, Math.min(1.3, force.scale ?? 1)));

    // Clean physical offsets so tangent forces don't collide with body edges
    if (force.at === 'top' && (force.dir === 'left' || force.dir === 'right')) {
      y1 -= 4;
    } else if (force.at === 'bottom' && (force.dir === 'left' || force.dir === 'right')) {
      y1 += 4;
    }

    // Separate opposing vertical forces (gravity vs normal) slightly horizontally for crisp readability
    if (needVerticalSplit && (force.at === 'center' || force.at === 'bottom')) {
      if (force.dir === 'down') x1 += 10;
      if (force.dir === 'up') x1 -= 12;
    }

    // For normal force pushing UP onto bottom surface, draw arrow arriving at bottom surface from below
    let x2 = x1 + Math.cos(rad) * len;
    let y2 = y1 + Math.sin(rad) * len;

    if (force.kind === 'normal' && force.at === 'bottom' && force.dir === 'up') {
      const startY = Math.min(H - 16, y1 + len);
      x2 = x1;
      y2 = y1 + 2;
      y1 = startY;
    } else if (force.kind === 'gravity' && force.at === 'top' && force.dir === 'down') {
      const startY = Math.max(30, y1 - len);
      x2 = x1;
      y2 = y1 - 2;
      y1 = startY;
    } else if (force.kind === 'external' && force.at === 'top' && force.dir === 'down') {
      const startY = Math.max(28, y1 - len);
      x2 = x1;
      y2 = y1 - 2;
      y1 = startY;
    }

    // Clamp endpoints gently inside viewBox margins
    x1 = Math.max(18, Math.min(W - 18, x1));
    y1 = Math.max(26, Math.min(H - 14, y1));
    x2 = Math.max(18, Math.min(W - 18, x2));
    y2 = Math.max(26, Math.min(H - 14, y2));

    const color = COLORS[force.kind] ?? COLORS.external;
    const marker = MARKER_ID[force.kind] ?? MARKER_ID.external;
    const dash = force.dashed || force.kind === 'inertia' ? ' stroke-dasharray="4.5 3"' : '';

    parts.push(
      `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${color}" stroke-width="${force.dashed ? '2.2' : '2.6'}" stroke-linecap="round"${dash} marker-end="url(#${marker})"/>`
    );

    // Smart label placement near the tip of the vector
    const dx = x2 - x1;
    const dy = y2 - y1;
    let lx = x2;
    let ly = y2;
    let anchor: 'start' | 'middle' | 'end' = 'start';

    if (Math.abs(dx) >= Math.abs(dy)) {
      if (dx >= 0) {
        lx = Math.min(W - 10, x2 + 8);
        ly = y2 + 4;
        anchor = 'start';
      } else {
        lx = Math.max(10, x2 - 8);
        ly = y2 + 4;
        anchor = 'end';
      }
    } else {
      if (dy >= 0) {
        lx = x2 + (needVerticalSplit ? 10 : 9);
        ly = Math.min(H - 8, y2 - 4);
        anchor = 'start';
      } else {
        lx = x2 - (needVerticalSplit ? 10 : -9);
        ly = Math.max(36, y1 > y2 && force.kind === 'normal' ? y1 - 6 : y2 + 8);
        anchor = needVerticalSplit ? 'end' : 'start';
      }
    }

    parts.push(renderMathText(lx, ly, force.label, color, anchor, 13.5));
  });

  // Curved rotational arrows (α / ω)
  (spec.rotations ?? []).forEach((rot) => {
    const [cx, cy] = anchors.center;
    const r = Math.min(54, radius + 10);
    const kind: ForceColorKind = rot.kind ?? 'inertia';
    const color = COLORS[kind] ?? COLORS.inertia;
    const marker = MARKER_ID[kind] ?? MARKER_ID.inertia;
    const dash = rot.dashed !== false ? ' stroke-dasharray="4 2.5"' : '';

    if (rot.dir === 'cw') {
      const sx = cx + r * 0.45;
      const sy = cy - r * 0.88;
      const ex = cx + r * 0.96;
      const ey = cy - r * 0.15;
      parts.push(
        `<path d="M ${sx.toFixed(1)} ${sy.toFixed(1)} A ${r} ${r} 0 0 1 ${ex.toFixed(1)} ${ey.toFixed(1)}" fill="none" stroke="${color}" stroke-width="2.1"${dash} marker-end="url(#${marker})"/>`
      );
      parts.push(renderMathText(ex + 6, sy + 6, rot.label, color, 'start', 13));
    } else {
      const sx = cx - r * 0.45;
      const sy = cy - r * 0.88;
      const ex = cx - r * 0.96;
      const ey = cy - r * 0.15;
      parts.push(
        `<path d="M ${sx.toFixed(1)} ${sy.toFixed(1)} A ${r} ${r} 0 0 0 ${ex.toFixed(1)} ${ey.toFixed(1)}" fill="none" stroke="${color}" stroke-width="2.1"${dash} marker-end="url(#${marker})"/>`
      );
      parts.push(renderMathText(ex - 6, sy + 6, rot.label, color, 'end', 13));
    }
  });

  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg" font-family="-apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif">${DEFS}${parts.join('')}</svg>`;
}

/**
 * Safely validates an untrusted LLM-generated fbdSpec object before compiling it to SVG.
 */
export function parseAndRenderFbdSpec(raw: unknown): string | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  if (!obj.body || typeof obj.body !== 'object') return undefined;

  const validBodyTypes: FbdBodyType[] = [
    'block',
    'cart',
    'cylinder',
    'pulley',
    'disk',
    'rod',
    'pendulum',
    'incline',
    'system',
  ];
  const validAnchors: FbdAnchor[] = [
    'center',
    'top',
    'bottom',
    'left',
    'right',
    'top-left',
    'top-right',
    'bottom-left',
    'bottom-right',
    'hinge',
  ];
  const validDirs: FbdDirection[] = [
    'up',
    'down',
    'left',
    'right',
    'up-left',
    'up-right',
    'down-left',
    'down-right',
    'slope-up',
    'slope-down',
    'normal-out',
    'normal-in',
  ];
  const validKinds: ForceColorKind[] = [
    'gravity',
    'normal',
    'tension',
    'friction',
    'inertia',
    'external',
    'motion',
  ];

  const rawBody = obj.body as Record<string, unknown>;
  const bodyType =
    typeof rawBody.type === 'string' && validBodyTypes.includes(rawBody.type as FbdBodyType)
      ? (rawBody.type as FbdBodyType)
      : 'block';

  const rawForces = Array.isArray(obj.forces) ? obj.forces : [];
  const forces: FbdForceSpec[] = rawForces
    .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
    .map((f): FbdForceSpec => ({
      label: typeof f.label === 'string' ? f.label : 'F',
      kind:
        typeof f.kind === 'string' && validKinds.includes(f.kind as ForceColorKind)
          ? (f.kind as ForceColorKind)
          : 'external',
      at:
        typeof f.at === 'string' && validAnchors.includes(f.at as FbdAnchor)
          ? (f.at as FbdAnchor)
          : 'center',
      dir:
        typeof f.dir === 'string' && validDirs.includes(f.dir as FbdDirection)
          ? (f.dir as FbdDirection)
          : 'right',
      angleDeg: typeof f.angleDeg === 'number' ? f.angleDeg : undefined,
      dashed: typeof f.dashed === 'boolean' ? f.dashed : undefined,
      scale: typeof f.scale === 'number' ? f.scale : undefined,
    }));

  const rawRotations = Array.isArray(obj.rotations) ? obj.rotations : [];
  const rotations: FbdRotationSpec[] = rawRotations
    .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
    .map((r): FbdRotationSpec => ({
      label: typeof r.label === 'string' ? r.label : '\\alpha',
      dir: r.dir === 'ccw' ? 'ccw' : 'cw',
      kind:
        typeof r.kind === 'string' && validKinds.includes(r.kind as ForceColorKind)
          ? (r.kind as ForceColorKind)
          : 'inertia',
      dashed: typeof r.dashed === 'boolean' ? r.dashed : true,
    }));

  if (forces.length === 0 && rotations.length === 0) return undefined;

  const spec: FbdSpec = {
    caption: typeof obj.caption === 'string' ? obj.caption : '受力分析图',
    body: {
      type: bodyType,
      label: typeof rawBody.label === 'string' ? rawBody.label : '',
      subBodyLabel: typeof rawBody.subBodyLabel === 'string' ? rawBody.subBodyLabel : undefined,
      ground: typeof rawBody.ground === 'boolean' ? rawBody.ground : undefined,
      hingeAt:
        rawBody.hingeAt === 'center' ||
        rawBody.hingeAt === 'top' ||
        rawBody.hingeAt === 'left' ||
        rawBody.hingeAt === 'right'
          ? rawBody.hingeAt
          : undefined,
      angleLabel: typeof rawBody.angleLabel === 'string' ? rawBody.angleLabel : undefined,
    },
    forces,
    rotations: rotations.length > 0 ? rotations : undefined,
  };

  return renderFbdSpecToSvg(spec);
}
