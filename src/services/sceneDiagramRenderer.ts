import { formatMathTspans, parseAndRenderFbdSpec } from './fbdRenderer';

export type SceneType =
  | 'wedge_roller'
  | 'cart_roller'
  | 'pulley_roller_block'
  | 'rod_spring_rope'
  | 'pendulum_spring'
  | 'disk_impact'
  | 'concave_roller'
  | 'scissor_jack'
  | 'spring_mass_damper';

export interface SceneDiagramSpec {
  scene: SceneType;
  /** Optional concise diagram title/subtitle */
  caption?: string;
  /** Main body / wedge / cart / disk / rod mass or name, e.g. "M", "m_1", "AB" */
  primaryLabel?: string;
  /** Secondary body mass or name, e.g. "m", "m_2" */
  secondaryLabel?: string;
  /** Third body mass or name (for 3-body pulley system), e.g. "m_3" */
  tertiaryLabel?: string;
  /** Shape of moving body on wedge/cart: cylinder (roller) or block */
  bodyShape?: 'cylinder' | 'block';
  /** Angle symbol, e.g. "\\alpha", "\\theta" */
  angleLabel?: string;
  /** Angle value in degrees (default 26) */
  angleDeg?: number;
  /** External driving force label, e.g. "F", "P" */
  forceLabel?: string;
  /** External force direction */
  forceDir?: 'left' | 'right' | 'down' | 'up';
  /** Relative motion / acceleration label on secondary body, e.g. "a_r", "v_0" */
  motionLabel?: string;
  /** Base/wedge/cart acceleration label, e.g. "a", "a_M" */
  baseMotionLabel?: string;
  /** Base motion direction */
  baseMotionDir?: 'left' | 'right';
  /** For pulley_roller_block: where rope attaches on cylinder */
  ropeAttach?: 'top' | 'center' | 'inner-top';
  /** For pulley_roller_block: draw concentric inner hub for stepped roller */
  steppedHub?: boolean;
  /** For pulley_roller_block: whether roller is on horizontal ground or incline */
  surface?: 'horizontal' | 'incline';
  /** For rod_spring_rope: left/right support types */
  leftSupport?: 'spring' | 'rope' | 'hinge';
  rightSupport?: 'spring' | 'rope' | 'hinge' | 'cut-rope';
  /** For spring_mass_damper: show damper & second mass */
  hasDamper?: boolean;
  twoMasses?: boolean;
  /** Spring stiffness label(s), e.g. "k_1" or "k" */
  springLabel?: string;
  /** Secondary spring stiffness label for 2-DOF system, e.g. "k_2" */
  secondarySpringLabel?: string;
  /** Radius label, e.g. "R", "r" */
  radiusLabel?: string;
  /** Length label, e.g. "L", "l" */
  lengthLabel?: string;
  /** Optional fallback FbdSpec if scene is generic */
  fbdFallback?: unknown;
}

const DEFS = `<defs>
  <marker id="sc-arr-red" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill="#DC2626"/></marker>
  <marker id="sc-arr-teal" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill="#0891B2"/></marker>
  <marker id="sc-arr-amber" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill="#D97706"/></marker>
  <marker id="sc-arr-blue" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill="#2563EB"/></marker>
  <marker id="sc-arr-rose" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill="#E11D48"/></marker>
  <pattern id="sc-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <line x1="0" y1="0" x2="0" y2="8" stroke="#94A3B8" stroke-width="1.2"/>
  </pattern>
</defs>`;

function wrapSvg(body: string, w = 320, h = 190): string {
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg" font-family="-apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif">${DEFS}${body}</svg>`;
}

function mLabel(
  x: number,
  y: number,
  label: string,
  color = '#1E293B',
  anchor: 'start' | 'middle' | 'end' = 'middle',
  size = 13.5
): string {
  if (!label) return '';
  return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}" font-family="Georgia, 'Times New Roman', serif" font-size="${size}" font-weight="600" fill="${color}" paint-order="stroke" stroke="#FFFFFF" stroke-width="3.6" stroke-linejoin="round">${formatMathTspans(label, size)}</text>`;
}

function groundLine(x1: number, x2: number, y: number): string {
  return `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="#334155" stroke-width="2"/><rect x="${x1}" y="${y}" width="${x2 - x1}" height="8" fill="url(#sc-hatch)"/>`;
}

function ceilingLine(x1: number, x2: number, y: number): string {
  return `<rect x="${x1}" y="${y - 8}" width="${x2 - x1}" height="8" fill="url(#sc-hatch)"/><line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="#334155" stroke-width="2"/>`;
}

function coilSpringPath(x1: number, y1: number, x2: number, y2: number, coils = 6, amp = 6.5): string {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 12) return `M ${x1} ${y1} L ${x2} ${y2}`;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const lead = Math.min(11, len * 0.14);
  const bodyLen = len - 2 * lead;
  const step = bodyLen / coils;

  const p = (t: number, s: number) =>
    `${(x1 + ux * t + nx * s).toFixed(1)} ${(y1 + uy * t + ny * s).toFixed(1)}`;

  const cmds: string[] = [`M ${p(0, 0)}`, `L ${p(lead, 0)}`];
  for (let i = 0; i < coils; i++) {
    const t0 = lead + i * step;
    const tMid = t0 + step * 0.5;
    const t1 = t0 + step;
    cmds.push(`Q ${p(t0 + step * 0.25, amp * 1.45)} ${p(tMid, 0)}`);
    cmds.push(`Q ${p(t0 + step * 0.75, -amp * 1.45)} ${p(t1, 0)}`);
  }
  cmds.push(`L ${p(len, 0)}`);
  return cmds.join(' ');
}

function pinHinge(cx: number, cy: number, attach: 'top' | 'left' | 'right' = 'top'): string {
  if (attach === 'left') {
    const wx = cx - 16;
    return (
      `<rect x="${wx - 8}" y="${cy - 18}" width="8" height="36" fill="url(#sc-hatch)"/>` +
      `<line x1="${wx}" y1="${cy - 18}" x2="${wx}" y2="${cy + 18}" stroke="#334155" stroke-width="2"/>` +
      `<polygon points="${wx},${cy - 9} ${wx},${cy + 9} ${cx},${cy}" fill="#E2E8F0" stroke="#334155" stroke-width="1.6"/>`
    );
  }
  if (attach === 'right') {
    const wx = cx + 16;
    return (
      `<rect x="${wx}" y="${cy - 18}" width="8" height="36" fill="url(#sc-hatch)"/>` +
      `<line x1="${wx}" y1="${cy - 18}" x2="${wx}" y2="${cy + 18}" stroke="#334155" stroke-width="2"/>` +
      `<polygon points="${wx},${cy - 9} ${wx},${cy + 9} ${cx},${cy}" fill="#E2E8F0" stroke="#334155" stroke-width="1.6"/>`
    );
  }
  return `<polygon points="${cx - 9},${cy - 13} ${cx + 9},${cy - 13} ${cx},${cy}" fill="#E2E8F0" stroke="#334155" stroke-width="1.6"/>`;
}

function pinCircle(cx: number, cy: number): string {
  return `<circle cx="${cx}" cy="${cy}" r="3.8" fill="#FFFFFF" stroke="#334155" stroke-width="2"/>`;
}

function renderWedgeRoller(spec: SceneDiagramSpec): string {
  const W = 320;
  const H = 190;
  const gy = 148;
  const leftX = 68;
  const rightX = 248;
  const angleDeg = Math.max(18, Math.min(36, spec.angleDeg ?? 25));
  const rad = (angleDeg * Math.PI) / 180;
  const baseW = rightX - leftX;
  const topY = gy - baseW * Math.tan(rad);

  // Unit tangent going DOWN the slope (from upper-right to lower-left)
  const tx = -Math.cos(rad);
  const ty = Math.sin(rad);
  // Outward normal pointing UP-LEFT away from the slope
  const nx = -Math.sin(rad);
  const ny = -Math.cos(rad);

  // Contact point at 48% up the slope from leftX
  const frac = 0.48;
  const cxContact = leftX + baseW * frac;
  const cyContact = gy - baseW * frac * Math.tan(rad);

  const isBlock = spec.bodyShape === 'block';
  const r = isBlock ? 17 : 21;
  const bodyCx = cxContact + nx * r;
  const bodyCy = cyContact + ny * r;

  const parts: string[] = [];
  parts.push(groundLine(26, 294, gy));

  // Wedge triangle
  parts.push(
    `<polygon points="${leftX},${gy} ${rightX},${gy} ${rightX},${topY.toFixed(1)}" fill="#EFF6FF" stroke="#1E3A8A" stroke-width="2.2" stroke-linejoin="round"/>`
  );

  // Angle arc inside acute left corner
  const arcR = 32;
  const ax = leftX + arcR * Math.cos(rad);
  const ay = gy - arcR * Math.sin(rad);
  parts.push(
    `<path d="M ${leftX + arcR} ${gy} A ${arcR} ${arcR} 0 0 0 ${ax.toFixed(1)} ${ay.toFixed(1)}" fill="none" stroke="#0891B2" stroke-width="1.6"/>`
  );
  parts.push(
    mLabel(
      leftX + arcR + 12,
      gy - 7,
      spec.angleLabel || '\\alpha',
      '#0891B2',
      'start',
      12.5
    )
  );

  // Wedge label M
  parts.push(mLabel(rightX - 36, gy - 20, spec.primaryLabel || 'M', '#1E3A8A', 'middle', 14));

  // Roller or Block sitting EXACTLY tangent to slope
  if (isBlock) {
    const bw = 38;
    const bh = 24;
    parts.push(
      `<g transform="translate(${bodyCx.toFixed(1)},${bodyCy.toFixed(1)}) rotate(${(-angleDeg).toFixed(1)})">` +
        `<rect x="${-bw / 2}" y="${-bh / 2}" width="${bw}" height="${bh}" rx="3.5" fill="#FEF3C7" stroke="#B45309" stroke-width="2.2"/>` +
        `</g>`
    );
  } else {
    parts.push(
      `<circle cx="${bodyCx.toFixed(1)}" cy="${bodyCy.toFixed(1)}" r="${r}" fill="#FEF3C7" stroke="#B45309" stroke-width="2.3"/>`
    );
    parts.push(`<circle cx="${bodyCx.toFixed(1)}" cy="${bodyCy.toFixed(1)}" r="2.8" fill="#B45309"/>`);
  }

  // Secondary body label placed cleanly along outward normal above body
  parts.push(
    mLabel(
      bodyCx + nx * (r + 13),
      bodyCy + ny * (r + 13) + 4,
      spec.secondaryLabel || 'm',
      '#B45309',
      'middle',
      13.5
    )
  );

  // Relative motion/acceleration arrow STRICTLY PARALLEL to slope (offset cleanly above body)
  if (spec.motionLabel) {
    const startX = bodyCx + nx * (r + 4) - tx * 12;
    const startY = bodyCy + ny * (r + 4) - ty * 12;
    const endX = startX + tx * 48;
    const endY = startY + ty * 48;
    parts.push(
      `<line x1="${startX.toFixed(1)}" y1="${startY.toFixed(1)}" x2="${endX.toFixed(1)}" y2="${endY.toFixed(1)}" stroke="#0891B2" stroke-width="2.2" stroke-dasharray="4 2.5" stroke-linecap="round" marker-end="url(#sc-arr-teal)"/>`
    );
    parts.push(
      mLabel(
        endX + nx * 10 - 6,
        endY + ny * 10,
        spec.motionLabel,
        '#0891B2',
        'end',
        12.5
      )
    );
  }

  // External driving force on wedge if present
  if (spec.forceLabel) {
    const isRight = spec.forceDir !== 'left';
    const fx1 = isRight ? rightX + 4 : rightX + 44;
    const fx2 = isRight ? rightX + 48 : rightX + 4;
    const fy = gy - 26;
    parts.push(
      `<line x1="${fx1}" y1="${fy}" x2="${fx2}" y2="${fy}" stroke="#DC2626" stroke-width="2.5" stroke-linecap="round" marker-end="url(#sc-arr-red)"/>`
    );
    parts.push(mLabel(isRight ? fx2 + 8 : fx1 + 8, fy + 4, spec.forceLabel, '#DC2626', 'start', 13.5));
  }

  // Base/wedge acceleration arrow cleanly below ground line or to the right
  if (spec.baseMotionLabel) {
    const isLeft = spec.baseMotionDir !== 'right';
    const ax1 = isLeft ? 196 : 136;
    const ax2 = isLeft ? 136 : 196;
    const ay = gy + 24;
    parts.push(
      `<line x1="${ax1}" y1="${ay}" x2="${ax2}" y2="${ay}" stroke="#E11D48" stroke-width="2.3" stroke-dasharray="4.5 2.5" stroke-linecap="round" marker-end="url(#sc-arr-rose)"/>`
    );
    parts.push(
      mLabel(
        isLeft ? ax2 - 8 : ax2 + 8,
        ay + 4,
        spec.baseMotionLabel,
        '#E11D48',
        isLeft ? 'end' : 'start',
        13
      )
    );
  }

  return wrapSvg(parts.join(''), W, H);
}

function renderCartRoller(spec: SceneDiagramSpec): string {
  const W = 320;
  const H = 190;
  const gy = 152;
  const cartX = 76;
  const cartW = 148;
  const cartH = 26;
  const cartY = gy - 9 - cartH;
  const isBlock = spec.bodyShape === 'block';

  const parts: string[] = [];
  parts.push(groundLine(26, 294, gy));

  // Cart + wheels
  parts.push(
    `<rect x="${cartX}" y="${cartY}" width="${cartW}" height="${cartH}" rx="4.5" fill="#EFF6FF" stroke="#1E3A8A" stroke-width="2.2"/>`
  );
  parts.push(`<circle cx="${cartX + 26}" cy="${gy - 4.5}" r="4.5" fill="#475569"/>`);
  parts.push(`<circle cx="${cartX + cartW - 26}" cy="${gy - 4.5}" r="4.5" fill="#475569"/>`);
  parts.push(mLabel(cartX + cartW / 2, cartY + 18, spec.primaryLabel || 'M', '#1E3A8A', 'middle', 13.5));

  // Roller or block on cart
  const cx = cartX + cartW * 0.48;
  if (isBlock) {
    const bw = 40;
    const bh = 28;
    parts.push(
      `<rect x="${cx - bw / 2}" y="${cartY - bh}" width="${bw}" height="${bh}" rx="4" fill="#FEF3C7" stroke="#B45309" stroke-width="2.2"/>`
    );
    parts.push(mLabel(cx, cartY - bh / 2 + 5, spec.secondaryLabel || 'm', '#B45309', 'middle', 13));
  } else {
    const r = 26;
    const cy = cartY - r;
    parts.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="#FEF3C7" stroke="#B45309" stroke-width="2.3"/>`);
    parts.push(`<circle cx="${cx}" cy="${cy}" r="2.8" fill="#B45309"/>`);
    parts.push(mLabel(cx + 12, cy - 6, spec.secondaryLabel || 'm', '#B45309', 'start', 13));
    if (spec.radiusLabel) {
      parts.push(`<line x1="${cx}" y1="${cy}" x2="${cx - r * 0.72}" y2="${cy - r * 0.68}" stroke="#B45309" stroke-width="1.3"/>`);
      parts.push(mLabel(cx - 12, cy - 11, spec.radiusLabel, '#B45309', 'end', 11));
    }
  }

  // External force on cart
  const fLabel = spec.forceLabel || 'F';
  const fy = cartY + cartH / 2;
  parts.push(
    `<line x1="${cartX + cartW}" y1="${fy}" x2="${cartX + cartW + 56}" y2="${fy}" stroke="#DC2626" stroke-width="2.6" stroke-linecap="round" marker-end="url(#sc-arr-red)"/>`
  );
  parts.push(mLabel(cartX + cartW + 64, fy + 4, fLabel, '#DC2626', 'start', 14));

  return wrapSvg(parts.join(''), W, H);
}

function renderPulleyRollerBlock(spec: SceneDiagramSpec): string {
  const W = 320;
  const H = 190;
  const parts: string[] = [];

  if (spec.surface === 'incline') {
    const gy = 162;
    const lx = 36;
    const rx = 210;
    const topY = 66;
    const rad = Math.atan2(gy - topY, rx - lx);
    const nx = -Math.sin(rad);
    const ny = -Math.cos(rad);
    const r = 22;
    const frac = 0.45;
    const cxContact = lx + (rx - lx) * frac;
    const cyContact = gy - (gy - topY) * frac;
    const cx = cxContact + nx * r;
    const cy = cyContact + ny * r;

    const px = rx + 6;
    const py = topY - 4;
    const pr = 15;

    parts.push(groundLine(20, 224, gy));
    parts.push(
      `<polygon points="${lx},${gy} ${rx},${gy} ${rx},${topY}" fill="#EFF6FF" stroke="#1E3A8A" stroke-width="2"/>`
    );
    parts.push(mLabel(lx + 42, gy - 8, spec.angleLabel || '\\theta', '#0891B2', 'start', 12));

    // Rope from cylinder center/top to pulley
    const ropeStartX = spec.ropeAttach === 'top' ? cx + nx * r : cx;
    const ropeStartY = spec.ropeAttach === 'top' ? cy + ny * r : cy;
    parts.push(
      `<line x1="${ropeStartX.toFixed(1)}" y1="${ropeStartY.toFixed(1)}" x2="${(px + nx * pr).toFixed(1)}" y2="${(py + ny * pr).toFixed(1)}" stroke="#D97706" stroke-width="2"/>`
    );
    parts.push(`<line x1="${px + pr}" y1="${py}" x2="${px + pr}" y2="120" stroke="#D97706" stroke-width="2"/>`);

    // Cylinder
    parts.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" fill="#FEF3C7" stroke="#B45309" stroke-width="2.2"/>`);
    parts.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="2.6" fill="#B45309"/>`);
    parts.push(mLabel(cx + nx * (r + 12), cy + ny * (r + 12) + 4, spec.primaryLabel || 'm_1', '#B45309', 'middle', 12.5));

    // Pulley
    parts.push(`<circle cx="${px}" cy="${py}" r="${pr}" fill="#E0E7FF" stroke="#3730A3" stroke-width="2"/>`);
    parts.push(`<circle cx="${px}" cy="${py}" r="2.5" fill="#3730A3"/>`);
    parts.push(mLabel(px + 2, py - pr - 8, spec.secondaryLabel || 'm_2', '#3730A3', 'middle', 12));

    // Hanging block
    const bx = px + pr - 16;
    parts.push(`<rect x="${bx}" y="120" width="32" height="28" rx="4" fill="#FEE2E2" stroke="#991B1B" stroke-width="2"/>`);
    parts.push(mLabel(px + pr, 139, spec.tertiaryLabel || 'm_3', '#991B1B', 'middle', 12.5));
    return wrapSvg(parts.join(''), W, H);
  }

  // Horizontal table + pulley at edge + hanging block
  const ty = 118;
  const tableEnd = 222;
  const r = 30;
  const rInner = 15;
  const hasHub = Boolean(spec.steppedHub || spec.ropeAttach === 'inner-top');
  const cx = 104;
  const cy = ty - r;
  const pr = 15;
  const ropeY =
    spec.ropeAttach === 'top'
      ? cy - r
      : hasHub
        ? cy - rInner
        : cy;
  const px = tableEnd + 14;
  const py = ropeY + pr;

  // Table block + proper triangular pulley bracket
  parts.push(`<rect x="24" y="${ty}" width="${tableEnd - 24}" height="10" fill="#E2E8F0" stroke="#334155" stroke-width="1.8"/>`);
  parts.push(`<rect x="24" y="${ty + 10}" width="${tableEnd - 24}" height="8" fill="url(#sc-hatch)"/>`);
  parts.push(`<polygon points="${tableEnd - 12},${ty} ${tableEnd},${ty} ${px},${py}" fill="#CBD5E1" stroke="#334155" stroke-width="1.6" stroke-linejoin="round"/>`);

  // Rope tangent to cylinder/hub and pulley
  parts.push(`<line x1="${cx}" y1="${ropeY}" x2="${px}" y2="${ropeY}" stroke="#D97706" stroke-width="2.2"/>`);
  parts.push(`<line x1="${px + pr}" y1="${py}" x2="${px + pr}" y2="134" stroke="#D97706" stroke-width="2.2"/>`);

  // Cylinder (+ optional concentric inner hub)
  parts.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="#FEF3C7" stroke="#B45309" stroke-width="2.3"/>`);
  if (hasHub) {
    parts.push(`<circle cx="${cx}" cy="${cy}" r="${rInner}" fill="#FDE68A" stroke="#92400E" stroke-width="1.7" stroke-dasharray="3 2"/>`);
  }
  parts.push(`<circle cx="${cx}" cy="${cy}" r="2.8" fill="#78350F"/>`);
  parts.push(mLabel(cx - r - 10, cy + 4, spec.primaryLabel || 'm_1', '#B45309', 'end', 13));
  if (spec.radiusLabel) {
    parts.push(`<line x1="${cx}" y1="${cy}" x2="${(cx - r * 0.65).toFixed(1)}" y2="${(cy + r * 0.72).toFixed(1)}" stroke="#92400E" stroke-width="1.2"/>`);
    parts.push(mLabel(cx - 12, cy + 20, spec.radiusLabel, '#92400E', 'end', 10.5));
  }

  // Pulley
  parts.push(`<circle cx="${px}" cy="${py}" r="${pr}" fill="#E0E7FF" stroke="#3730A3" stroke-width="2"/>`);
  parts.push(`<circle cx="${px}" cy="${py}" r="2.8" fill="#FFFFFF" stroke="#3730A3" stroke-width="1.8"/>`);
  parts.push(mLabel(px + 6, py - pr - 8, spec.secondaryLabel || 'm_2', '#3730A3', 'middle', 12));

  // Hanging block
  const bx = px + pr - 17;
  parts.push(`<rect x="${bx}" y="134" width="34" height="30" rx="4" fill="#FEE2E2" stroke="#991B1B" stroke-width="2"/>`);
  parts.push(mLabel(px + pr, 154, spec.tertiaryLabel || 'm_3', '#991B1B', 'middle', 12.5));

  return wrapSvg(parts.join(''), W, H);
}

function renderRodSpringRope(spec: SceneDiagramSpec): string {
  const W = 320;
  const H = 190;
  const cy = 114;
  const ax = 82;
  const bx = 238;
  const ceilY = 36;
  const parts: string[] = [];

  const leftType = spec.leftSupport ?? 'spring';
  const rightType = spec.rightSupport ?? 'cut-rope';

  // Only draw ceiling over ceiling-attached supports
  if (leftType !== 'hinge' || rightType !== 'hinge') {
    const cx1 = leftType === 'hinge' ? bx - 36 : ax - 28;
    const cx2 = rightType === 'hinge' ? ax + 36 : bx + 28;
    parts.push(ceilingLine(cx1, cx2, ceilY));
  }

  // Left support
  if (leftType === 'spring') {
    parts.push(`<path d="${coilSpringPath(ax, ceilY, ax, cy - 5, 6, 6.5)}" fill="none" stroke="#D97706" stroke-width="2"/>`);
    parts.push(mLabel(ax - 18, (ceilY + cy) / 2, spec.springLabel || 'k', '#D97706', 'end', 12.5));
  } else if (leftType === 'hinge') {
    parts.push(pinHinge(ax, cy, 'left'));
  } else {
    parts.push(`<line x1="${ax}" y1="${ceilY}" x2="${ax}" y2="${cy - 5}" stroke="#059669" stroke-width="2"/>`);
  }

  // Right support
  if (rightType === 'spring') {
    parts.push(`<path d="${coilSpringPath(bx, ceilY, bx, cy - 5, 6, 6.5)}" fill="none" stroke="#D97706" stroke-width="2"/>`);
  } else if (rightType === 'hinge') {
    parts.push(pinHinge(bx, cy, 'right'));
  } else {
    parts.push(
      `<line x1="${bx}" y1="${ceilY}" x2="${bx}" y2="${cy - 5}" stroke="#059669" stroke-width="2"${rightType === 'cut-rope' ? ' stroke-dasharray="4 3"' : ''}/>`
    );
    if (rightType === 'cut-rope') {
      parts.push(`<text x="${bx + 10}" y="${(ceilY + cy) / 2 + 4}" font-size="12" fill="#DC2626" font-weight="600">✂</text>`);
    }
  }

  // Rod AB
  parts.push(`<rect x="${ax - 6}" y="${cy - 5}" width="${bx - ax + 12}" height="10" rx="5" fill="#FEF3C7" stroke="#78350F" stroke-width="2.2"/>`);
  parts.push(leftType === 'hinge' ? pinCircle(ax, cy) : `<circle cx="${ax}" cy="${cy}" r="3" fill="#78350F"/>`);
  parts.push(`<circle cx="${(ax + bx) / 2}" cy="${cy}" r="3.2" fill="#1E293B"/>`);
  parts.push(rightType === 'hinge' ? pinCircle(bx, cy) : `<circle cx="${bx}" cy="${cy}" r="3" fill="#78350F"/>`);

  // Clean endpoint & center labels
  parts.push(mLabel(ax, cy + 22, 'A', '#1E293B', 'middle', 12.5));
  parts.push(mLabel((ax + bx) / 2, cy - 13, 'C', '#1E293B', 'middle', 12));
  parts.push(mLabel(bx, cy + 22, 'B', '#1E293B', 'middle', 12.5));

  // Dimension line for length L
  const dimY = cy + 40;
  parts.push(`<line x1="${ax}" y1="${dimY}" x2="${bx}" y2="${dimY}" stroke="#94A3B8" stroke-width="1.2"/>`);
  parts.push(`<line x1="${ax}" y1="${dimY - 4}" x2="${ax}" y2="${dimY + 4}" stroke="#94A3B8" stroke-width="1.2"/>`);
  parts.push(`<line x1="${bx}" y1="${dimY - 4}" x2="${bx}" y2="${dimY + 4}" stroke="#94A3B8" stroke-width="1.2"/>`);
  parts.push(mLabel((ax + bx) / 2, dimY + 4, spec.lengthLabel || 'L', '#475569', 'middle', 12));

  return wrapSvg(parts.join(''), W, H);
}

function renderPendulumSpring(spec: SceneDiagramSpec): string {
  const W = 320;
  const H = 190;
  const ox = 148;
  const oy = 38;
  const angleDeg = Math.max(18, Math.min(42, spec.angleDeg ?? 30));
  const rad = (angleDeg * Math.PI) / 180;
  const len = 104;
  const bx = ox + len * Math.sin(rad);
  const by = oy + len * Math.cos(rad);

  const parts: string[] = [];
  parts.push(ceilingLine(104, 192, oy));
  parts.push(`<circle cx="${ox}" cy="${oy}" r="3.6" fill="#1E293B"/>`);
  parts.push(mLabel(ox - 14, oy - 12, 'O', '#1E293B', 'end', 12));
  parts.push(`<line x1="${ox}" y1="${oy}" x2="${ox}" y2="168" stroke="#94A3B8" stroke-width="1.3" stroke-dasharray="4 3"/>`);

  if (spec.springLabel) {
    parts.push(`<path d="${coilSpringPath(ox, oy, bx, by, 7, 6)}" fill="none" stroke="#D97706" stroke-width="2"/>`);
    parts.push(mLabel((ox + bx) / 2 + 16, (oy + by) / 2 - 4, spec.springLabel, '#D97706', 'start', 12.5));
  } else {
    parts.push(`<line x1="${ox}" y1="${oy}" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}" stroke="#334155" stroke-width="2.2"/>`);
    parts.push(mLabel((ox + bx) / 2 + 12, (oy + by) / 2 - 4, spec.lengthLabel || 'l', '#334155', 'start', 12));
  }

  const arcR = 38;
  parts.push(
    `<path d="M ${ox} ${oy + arcR} A ${arcR} ${arcR} 0 0 0 ${(ox + arcR * Math.sin(rad)).toFixed(1)} ${(oy + arcR * Math.cos(rad)).toFixed(1)}" fill="none" stroke="#0891B2" stroke-width="1.5"/>`
  );
  parts.push(mLabel(ox + 15, oy + arcR + 14, spec.angleLabel || '\\theta', '#0891B2', 'middle', 12.5));

  parts.push(`<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="12" fill="#FEF3C7" stroke="#B45309" stroke-width="2.2"/>`);
  parts.push(mLabel(bx, by + 4.5, spec.primaryLabel || 'm', '#B45309', 'middle', 12.5));

  return wrapSvg(parts.join(''), W, H);
}

function renderDiskImpact(spec: SceneDiagramSpec): string {
  const W = 320;
  const H = 190;
  const cx = 186;
  const cy = 104;
  const r = 46;
  const oy = cy - r;

  const parts: string[] = [];
  parts.push(ceilingLine(152, 220, oy - 13));
  parts.push(pinHinge(cx, oy, 'top'));
  parts.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="#FEF3C7" stroke="#B45309" stroke-width="2.3"/>`);
  parts.push(pinCircle(cx, oy));
  parts.push(`<circle cx="${cx}" cy="${cy}" r="3" fill="#1E293B"/>`);
  parts.push(mLabel(cx + 12, oy - 2, 'O', '#059669', 'start', 12));
  parts.push(mLabel(cx + 12, cy + 4, 'C', '#1E293B', 'start', 12));
  parts.push(mLabel(cx - 18, cy - 10, spec.primaryLabel || 'm_1', '#B45309', 'end', 13));

  // Impacting ball
  const ballY = cy + r;
  parts.push(`<circle cx="122" cy="${ballY}" r="8" fill="#DBEAFE" stroke="#1D4ED8" stroke-width="2"/>`);
  parts.push(mLabel(122, ballY + 22, spec.secondaryLabel || 'm_2', '#1D4ED8', 'middle', 12));
  parts.push(
    `<line x1="60" y1="${ballY}" x2="108" y2="${ballY}" stroke="#0891B2" stroke-width="2.4" stroke-linecap="round" marker-end="url(#sc-arr-teal)"/>`
  );
  parts.push(mLabel(82, ballY - 10, spec.motionLabel || 'v_0', '#0891B2', 'middle', 13));

  return wrapSvg(parts.join(''), W, H);
}

function renderConcaveRoller(spec: SceneDiagramSpec): string {
  const W = 320;
  const H = 190;
  const ox = 160;
  const oy = 46;
  const bigR = 114;
  const smallR = 22;
  const angleDeg = 28;
  const rad = (angleDeg * Math.PI) / 180;
  const cx = ox + (bigR - smallR) * Math.sin(rad);
  const cy = oy + (bigR - smallR) * Math.cos(rad);

  const parts: string[] = [];
  parts.push(
    `<path d="M ${ox - 96} ${oy + 62} A ${bigR} ${bigR} 0 0 0 ${ox + 96} ${oy + 62}" fill="none" stroke="#334155" stroke-width="2.8"/>`
  );
  parts.push(`<circle cx="${ox}" cy="${oy}" r="3.4" fill="#059669"/>`);
  parts.push(mLabel(ox + 12, oy + 4, 'O', '#059669', 'start', 12.5));
  parts.push(`<line x1="${ox}" y1="${oy}" x2="${ox}" y2="${oy + bigR + 8}" stroke="#94A3B8" stroke-width="1.2" stroke-dasharray="4 3"/>`);
  parts.push(`<line x1="${ox}" y1="${oy}" x2="${cx.toFixed(1)}" y2="${cy.toFixed(1)}" stroke="#475569" stroke-width="1.5"/>`);
  parts.push(
    `<path d="M ${ox} ${oy + 38} A 38 38 0 0 0 ${(ox + 38 * Math.sin(rad)).toFixed(1)} ${(oy + 38 * Math.cos(rad)).toFixed(1)}" fill="none" stroke="#0891B2" stroke-width="1.5"/>`
  );
  parts.push(mLabel(ox + 14, oy + 52, spec.angleLabel || '\\theta', '#0891B2', 'middle', 12));

  parts.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${smallR}" fill="#FEF3C7" stroke="#B45309" stroke-width="2.2"/>`);
  parts.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="2.6" fill="#1E293B"/>`);
  parts.push(mLabel(cx + 28, cy + 4, spec.primaryLabel || 'm', '#B45309', 'start', 13));

  return wrapSvg(parts.join(''), W, H);
}

function renderScissorJack(spec: SceneDiagramSpec): string {
  const W = 320;
  const H = 190;
  const cx = 160;
  const topY = 48;
  const midY = 104;
  const botY = 160;
  const halfW = 74;

  const parts: string[] = [];
  parts.push(groundLine(94, 226, botY + 6));
  parts.push(
    `<polygon points="${cx},${topY} ${cx + halfW},${midY} ${cx},${botY} ${cx - halfW},${midY}" fill="#F8FAFC" stroke="#334155" stroke-width="2.2"/>`
  );
  parts.push(`<line x1="${cx - halfW}" y1="${midY}" x2="${cx + halfW}" y2="${midY}" stroke="#D97706" stroke-width="2" stroke-dasharray="5 3"/>`);
  parts.push(`<circle cx="${cx}" cy="${topY}" r="3.5" fill="#1E293B"/>`);
  parts.push(`<circle cx="${cx - halfW}" cy="${midY}" r="3.5" fill="#1E293B"/>`);
  parts.push(`<circle cx="${cx + halfW}" cy="${midY}" r="3.5" fill="#1E293B"/>`);
  parts.push(`<circle cx="${cx}" cy="${botY}" r="4" fill="#059669"/>`);
  parts.push(
    `<line x1="${cx}" y1="12" x2="${cx}" y2="${topY - 4}" stroke="#DC2626" stroke-width="2.6" stroke-linecap="round" marker-end="url(#sc-arr-red)"/>`
  );
  parts.push(mLabel(cx + 12, 28, spec.forceLabel || 'P', '#DC2626', 'start', 13.5));
  parts.push(mLabel(cx, midY - 10, spec.primaryLabel || 'F', '#D97706', 'middle', 12.5));
  parts.push(mLabel(cx - 26, midY + 26, spec.angleLabel || '\\theta', '#0891B2', 'middle', 12));

  return wrapSvg(parts.join(''), W, H);
}

function renderSpringMassDamper(spec: SceneDiagramSpec): string {
  const W = 320;
  const H = 190;
  const gy = 144;
  const wallX = 40;
  const m1X = 128;
  const mW = 46;
  const mH = 42;
  const mY = gy - mH;

  const parts: string[] = [];
  parts.push(groundLine(wallX, 294, gy));
  parts.push(`<rect x="${wallX - 8}" y="52" width="8" height="${gy - 52}" fill="url(#sc-hatch)"/>`);
  parts.push(`<line x1="${wallX}" y1="52" x2="${wallX}" y2="${gy}" stroke="#334155" stroke-width="2.2"/>`);

  // Parse spring labels cleanly (split "k_1, k_2" if LLM combined both into springLabel)
  const rawSpringParts = (spec.springLabel || '').split(/[,，、;；]+/).map((s) => s.trim()).filter(Boolean);
  const k1Label = rawSpringParts[0] || (spec.twoMasses ? 'k_1' : 'k');
  const k2Label = spec.secondarySpringLabel || rawSpringParts[1] || 'k_2';

  // Spring 1
  const spY = spec.hasDamper ? mY + 13 : mY + mH / 2;
  parts.push(`<path d="${coilSpringPath(wallX, spY, m1X, spY, 5, 6)}" fill="none" stroke="#D97706" stroke-width="2"/>`);
  parts.push(mLabel((wallX + m1X) / 2, spY - 14, k1Label, '#D97706', 'middle', 12.5));

  // Optional damper
  if (spec.hasDamper) {
    const dy = mY + 31;
    parts.push(`<line x1="${wallX}" y1="${dy}" x2="${wallX + 34}" y2="${dy}" stroke="#0891B2" stroke-width="1.8"/>`);
    parts.push(`<path d="M ${wallX + 34} ${dy - 7} L ${wallX + 52} ${dy - 7} M ${wallX + 34} ${dy + 7} L ${wallX + 52} ${dy + 7} M ${wallX + 34} ${dy - 7} L ${wallX + 34} ${dy + 7}" fill="none" stroke="#0891B2" stroke-width="1.8"/>`);
    parts.push(`<line x1="${wallX + 44}" y1="${dy - 5}" x2="${wallX + 44}" y2="${dy + 5}" stroke="#0891B2" stroke-width="2.2"/>`);
    parts.push(`<line x1="${wallX + 44}" y1="${dy}" x2="${m1X}" y2="${dy}" stroke="#0891B2" stroke-width="1.8"/>`);
    parts.push(mLabel((wallX + m1X) / 2, dy + 17, 'c', '#0891B2', 'middle', 12));
  }

  // Mass 1 + DOF arrow x_1
  parts.push(`<rect x="${m1X}" y="${mY}" width="${mW}" height="${mH}" rx="4.5" fill="#FEF3C7" stroke="#B45309" stroke-width="2.2"/>`);
  parts.push(mLabel(m1X + mW / 2, mY + mH / 2 + 5, spec.primaryLabel || (spec.twoMasses ? 'm_1' : 'm'), '#B45309', 'middle', 13.5));
  const x1Center = m1X + mW / 2;
  parts.push(`<line x1="${x1Center}" y1="${mY - 26}" x2="${x1Center}" y2="${mY - 8}" stroke="#94A3B8" stroke-width="1.2" stroke-dasharray="2.5 2"/>`);
  parts.push(`<line x1="${x1Center}" y1="${mY - 18}" x2="${x1Center + 30}" y2="${mY - 18}" stroke="#0891B2" stroke-width="2" marker-end="url(#sc-arr-teal)"/>`);
  parts.push(mLabel(x1Center + 16, mY - 26, spec.twoMasses ? 'x_1' : 'x', '#0891B2', 'middle', 12));

  if (spec.twoMasses) {
    const m2X = 232;
    const sp2Y = mY + mH / 2;
    parts.push(`<path d="${coilSpringPath(m1X + mW, sp2Y, m2X, sp2Y, 4, 6)}" fill="none" stroke="#D97706" stroke-width="2"/>`);
    parts.push(mLabel((m1X + mW + m2X) / 2, sp2Y - 14, k2Label, '#D97706', 'middle', 12));
    parts.push(`<rect x="${m2X}" y="${mY}" width="${mW}" height="${mH}" rx="4.5" fill="#EFF6FF" stroke="#1E3A8A" stroke-width="2.2"/>`);
    parts.push(mLabel(m2X + mW / 2, mY + mH / 2 + 5, spec.secondaryLabel || 'm_2', '#1E3A8A', 'middle', 13.5));
    const x2Center = m2X + mW / 2;
    parts.push(`<line x1="${x2Center}" y1="${mY - 26}" x2="${x2Center}" y2="${mY - 8}" stroke="#94A3B8" stroke-width="1.2" stroke-dasharray="2.5 2"/>`);
    parts.push(`<line x1="${x2Center}" y1="${mY - 18}" x2="${x2Center + 30}" y2="${mY - 18}" stroke="#0891B2" stroke-width="2" marker-end="url(#sc-arr-teal)"/>`);
    parts.push(mLabel(x2Center + 16, mY - 26, 'x_2', '#0891B2', 'middle', 12));
  } else if (spec.forceLabel) {
    const fy = mY + mH / 2;
    parts.push(
      `<line x1="${m1X + mW}" y1="${fy}" x2="${m1X + mW + 54}" y2="${fy}" stroke="#DC2626" stroke-width="2.5" stroke-linecap="round" marker-end="url(#sc-arr-red)"/>`
    );
    parts.push(mLabel(m1X + mW + 62, fy + 4, spec.forceLabel, '#DC2626', 'start', 13));
  }

  return wrapSvg(parts.join(''), W, H);
}

const VALID_SCENES: SceneType[] = [
  'wedge_roller',
  'cart_roller',
  'pulley_roller_block',
  'rod_spring_rope',
  'pendulum_spring',
  'disk_impact',
  'concave_roller',
  'scissor_jack',
  'spring_mass_damper',
];

/**
 * Deterministically compiles a structured `diagramSpec` JSON into a textbook-grade
 * SVG problem illustration with exact trigonometry, true <tspan> subscripts,
 * hatched ground/walls, real coil springs, and zero text overlap.
 */
export function parseAndRenderSceneDiagram(raw: unknown): string | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const scene = typeof obj.scene === 'string' && VALID_SCENES.includes(obj.scene as SceneType)
    ? (obj.scene as SceneType)
    : null;

  if (!scene) {
    if (obj.fbdFallback) return parseAndRenderFbdSpec(obj.fbdFallback);
    return undefined;
  }

  const spec = obj as unknown as SceneDiagramSpec;
  switch (scene) {
    case 'wedge_roller':
      return renderWedgeRoller(spec);
    case 'cart_roller':
      return renderCartRoller(spec);
    case 'pulley_roller_block':
      return renderPulleyRollerBlock(spec);
    case 'rod_spring_rope':
      return renderRodSpringRope(spec);
    case 'pendulum_spring':
      return renderPendulumSpring(spec);
    case 'disk_impact':
      return renderDiskImpact(spec);
    case 'concave_roller':
      return renderConcaveRoller(spec);
    case 'scissor_jack':
      return renderScissorJack(spec);
    case 'spring_mass_damper':
      return renderSpringMassDamper(spec);
    default:
      return undefined;
  }
}
