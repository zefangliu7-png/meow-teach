import { formatMathTspans, parseAndRenderFbdSpec } from './fbdRenderer';
import { repairSavedCircuit } from './circuitRenderer';

export type SceneType =
  | 'wedge_roller'
  | 'cart_roller'
  | 'pulley_roller_block'
  | 'rod_spring_rope'
  | 'pendulum_spring'
  | 'disk_impact'
  | 'concave_roller'
  | 'scissor_jack'
  | 'fixed_incline_roller'
  | 'cart_pendulum'
  | 'rod_impact'
  | 'rotating_rigid_body'
  | 'rotating_track_slider'
  | 'roller_spring'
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
  bodyShape?: 'cylinder' | 'block' | 'disk' | 'rod';
  springAttach?: 'center' | 'top';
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
  const r = isBlock ? 12 : 21;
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
  if (spec.forceLabel) parts.push(cartForce(spec.forceLabel, spec.forceDir === 'left', cartY + cartH / 2));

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
  const cart = spec.scene === 'cart_pendulum';
  const W = 320;
  const H = 190;
  const ox = 148;
  const oy = 38;
  const angleDeg = Math.max(18, Math.min(42, spec.angleDeg ?? 30));
  const rad = (angleDeg * Math.PI) / 180;
  const len = cart ? 82 : 104;
  const bx = ox + len * Math.sin(rad);
  const by = oy + len * Math.cos(rad);

  const parts: string[] = [];
  if (cart) {
    parts.push(groundLine(26, 294, 174),
      '<rect x="76" y="141" width="148" height="23" fill="#F1F5F9" stroke="#1E293B" stroke-width="2"/>',
      '<path d="M98 141V38H148 M98 61L121 38" fill="none" stroke="#1E293B" stroke-width="3"/>',
      '<circle cx="103" cy="169" r="5" fill="#334155"/><circle cx="197" cy="169" r="5" fill="#334155"/>',
      mLabel(150, 157, spec.primaryLabel || 'M'));
    if (spec.forceLabel) parts.push(cartForce(spec.forceLabel, spec.forceDir === 'left', 153));
  } else {
    parts.push(ceilingLine(104, 192, oy));
  }
  parts.push(mLabel(ox - 14, oy - 12, 'O', '#1E293B', 'end', 12));
  parts.push(`<line x1="${ox}" y1="${oy}" x2="${ox}" y2="${cart ? 136 : 168}" stroke="#94A3B8" stroke-width="1.3" stroke-dasharray="4 3"/>`);

  if (spec.springLabel && !cart) {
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
  parts.push(pinCircle(ox, oy), mLabel(bx, by + 4.5, (cart ? spec.secondaryLabel : spec.primaryLabel) || 'm', '#B45309', 'middle', 12.5));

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
  if (spec.forceLabel) parts.push(force(`M${cx} 12V${topY - 4}`), mLabel(cx + 12, 28, spec.forceLabel, '#DC2626', 'start', 13.5));
  if (spec.primaryLabel) parts.push(mLabel(cx, midY - 10, spec.primaryLabel, '#D97706', 'middle', 12.5));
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

const ink = '#1E293B';
const line = (d: string, width = 1.8) => `<path d="${d}" stroke="${ink}" stroke-width="${width}" fill="none"/>`;
const motion = (d: string) => `<path d="${d}" fill="none" stroke="#0891B2" stroke-width="2" marker-end="url(#sc-arr-teal)"/>`;
const force = (d: string) => `<path d="${d}" fill="none" stroke="#DC2626" stroke-width="2" marker-end="url(#sc-arr-red)"/>`;

function cartForce(label: string, left: boolean, y: number) {
  return force(`M${left ? 76 : 224} ${y}h${left ? -44 : 44}`) +
    mLabel(left ? 23 : 277, y + 4, label, '#DC2626', left ? 'end' : 'start');
}

// Tangent/normal coordinates keep the roller, spring and slope in contact.
function renderFixedSurface(spec: SceneDiagramSpec): string {
  const spring = spec.scene === 'roller_spring';
  const inclined = !spring || spec.surface === 'incline';
  const block = !spring && spec.bodyShape === 'block';
  const angle = inclined ? Math.max(12, Math.min(60, spec.angleDeg ?? 24)) : 0;
  const rad = angle * Math.PI / 180;
  const width = inclined ? Math.min(208, 158 / Math.tan(rad)) : 250;
  const height = width * Math.tan(rad);
  const x = inclined ? (300 - width) / 2 : 30;
  const y = inclined ? 212 : 136;
  const length = width / Math.cos(rad);
  const cx = length * (spring ? 0.42 : 0.52);
  const radius = block ? 15 : 26;
  const parts = [groundLine(x, x + width, y)];
  if (inclined) {
    parts.push(`<rect x="${x + width}" y="${y - height}" width="9" height="${height}" fill="url(#sc-hatch)"/>`,
      line(`M${x} ${y}l${width} ${-height}v${height}`, 2.1),
      line(`M${x + 37} ${y}A37 37 0 0 0 ${x + 37 * Math.cos(rad)} ${y - 37 * Math.sin(rad)}`, 1.3),
      mLabel(x + 60 * Math.cos(rad / 2), y - 60 * Math.sin(rad / 2) + 3, spec.angleLabel || '\\alpha'));
  }
  parts.push(`<g transform="translate(${x} ${y}) rotate(${-angle})">`,
    block ? `<rect x="${cx - 24}" y="-30" width="48" height="30" fill="#F1F5F9" stroke="${ink}" stroke-width="2"/>`
      : `<circle cx="${cx}" cy="-26" r="26" fill="#F8FAFC" stroke="${ink}" stroke-width="2"/>`,
    mLabel(cx, block ? -10 : -62, spec.primaryLabel || 'm'));
  if (!block && (spring || spec.radiusLabel)) {
    parts.push(line(`M${cx} -26l-20 -16.61`, 1.2), mLabel(cx - 20, -28, spec.radiusLabel || 'R', ink, 'end', 12));
  }
  if (spring) {
    const sy = (spec.springAttach ?? spec.ropeAttach) === 'top' ? -52 : -26;
    const wall = length - 22;
    parts.push(`<rect x="${wall}" y="-68" width="8" height="68" fill="url(#sc-hatch)"/>`,
      line(`M${wall} -68V0`, 2),
      line(coilSpringPath(cx + 26, sy, wall, sy, 6, 7)), line(`M${cx} ${sy}h26`),
      mLabel((cx + 26 + wall) / 2, sy - 13, spec.springLabel || 'k'));
  } else {
    if (spec.motionLabel) parts.push(motion(`M${cx - 32} ${-radius}h-46`),
      mLabel(cx - 55, -radius - 10, spec.motionLabel, '#0891B2'));
    if (spec.forceLabel) {
      const left = spec.forceDir === 'left' || spec.forceDir === 'down';
      const start = left ? cx + 76 : cx + 27;
      parts.push(force(`M${start} ${-radius}h${left ? -49 : 49}`), mLabel(cx + 52, -radius - 10, spec.forceLabel, '#DC2626'));
    }
  }
  if (!block) parts.push(`<circle cx="${cx}" cy="-26" r="2.6" fill="${ink}"/>`);
  parts.push('</g>');
  return wrapSvg(parts.join(''), 320, inclined ? 238 : 160);
}

function renderRodImpact(spec: SceneDiagramSpec): string {
  return wrapSvg([
    ceilingLine(145, 223, 22), pinHinge(184, 35),
    '<rect x="179" y="30" width="10" height="126" rx="5" fill="#E2E8F0" stroke="#1E293B" stroke-width="2"/>',
    pinCircle(184, 35), mLabel(164, 42, 'O'), mLabel(198, 43, 'A'), mLabel(184, 172, 'B'),
    mLabel(162, 93, spec.primaryLabel || 'm_1'),
    line('M211 35H239 M211 151H239 M232 35V151 M228 39l8 -8 M228 155l8 -8', 1.1),
    mLabel(247, 97, spec.lengthLabel || 'l'),
    '<circle cx="128" cy="145" r="10" fill="#F1F5F9" stroke="#1E293B" stroke-width="2"/>',
    mLabel(128, 171, spec.secondaryLabel || 'm_2'),
    motion('M50 145H111'), mLabel(81, 134, spec.motionLabel || 'v_0', '#0891B2'),
  ].join(''));
}

function renderRotatingBody(spec: SceneDiagramSpec): string {
  const rod = spec.bodyShape === 'rod';
  const x = rod ? 174 : 154;
  const y = rod ? 80 : 92;
  return wrapSvg([
    rod ? '<rect x="109" y="109" width="150" height="12" rx="6" transform="rotate(-30 114 115)" fill="#E2E8F0" stroke="#1E293B" stroke-width="2"/>'
      : '<circle cx="154" cy="92" r="68" fill="#F8FAFC" stroke="#1E293B" stroke-width="2"/>',
    line(`M114 115L${x} ${y}`, 1.3), pinHinge(114, 115, 'left'), pinCircle(114, 115),
    `<circle cx="${x}" cy="${y}" r="3" fill="${ink}"/>`,
    mLabel(114, 136, 'O'), mLabel(x + 6, y + 17, 'C'),
    mLabel((x + 114) / 2 - 5, (y + 115) / 2 - 10, spec.lengthLabel || (rod ? 'l' : 'e')),
    mLabel(rod ? 210 : 184, rod ? 42 : 70, spec.primaryLabel || 'm'),
    motion('M114 152A37 37 0 0 0 151 115'), mLabel(166, 140, spec.motionLabel || '\\omega', '#0891B2'),
  ].join(''));
}

function renderTrackSlider(spec: SceneDiagramSpec): string {
  const disk = spec.bodyShape === 'disk';
  const x = disk ? 136 : 62;
  const ball = disk ? 197 : 208;
  const parts = [
    disk ? '<circle cx="136" cy="102" r="90" fill="#F8FAFC" stroke="#1E293B" stroke-width="2"/>' : '',
    line(`M${x} 90H${disk ? 225 : 285} M${x} 114H${disk ? 225 : 285}`, 2),
    pinCircle(x, 102), mLabel(x + 12, 132, 'O'),
    motion(`M${x} 69a33 33 0 1 0 0 66`), mLabel(x - 41, 88, spec.baseMotionLabel || '\\omega', '#0891B2'),
    spec.bodyShape === 'block'
      ? `<rect x="${ball - 14}" y="90" width="28" height="24" fill="#E2E8F0" stroke="#1E293B" stroke-width="2"/>`
      : `<circle cx="${ball}" cy="102" r="12" fill="#E2E8F0" stroke="#1E293B" stroke-width="2"/>`,
    mLabel(ball, 135, spec.primaryLabel || 'm'), motion(`M${ball} 75h54`),
    mLabel(ball + 28, 64, spec.motionLabel || 'v_r', '#0891B2'),
  ];
  if (spec.springLabel) parts.push(line(coilSpringPath(x + 4, 102, ball - (spec.bodyShape === 'block' ? 14 : 12), 102, disk ? 4 : 7, 6)),
    mLabel((x + ball) / 2, 80, spec.springLabel));
  return wrapSvg(parts.join(''), 320, 205);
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
  'fixed_incline_roller',
  'cart_pendulum',
  'rod_impact',
  'rotating_rigid_body',
  'rotating_track_slider',
  'roller_spring',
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
  if (spec.angleDeg !== undefined && !Number.isFinite(spec.angleDeg)) return;
  try {
    const svg = renderScene(spec);
    return svg?.replace('<svg ', `<svg data-scene="${scene}" `);
  } catch {
    return undefined;
  }
}

function renderScene(spec: SceneDiagramSpec) {
  switch (spec.scene) {
    case 'fixed_incline_roller':
    case 'roller_spring':
      return renderFixedSurface(spec);
    case 'rod_impact':
      return renderRodImpact(spec);
    case 'rotating_rigid_body':
      return renderRotatingBody(spec);
    case 'rotating_track_slider':
      return renderTrackSlider(spec);
    case 'wedge_roller':
      return renderWedgeRoller(spec);
    case 'cart_roller':
      return renderCartRoller(spec);
    case 'pulley_roller_block':
      return renderPulleyRollerBlock(spec);
    case 'rod_spring_rope':
      return renderRodSpringRope(spec);
    case 'cart_pendulum':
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

const incline = /斜面|倾角|斜坡/;
const rolling = /圆柱|圆盘|滚轮|纯滚/;
const impact = /碰|撞/;
function movingWedge(text: string) {
  if (/固定.{0,6}(斜面|斜坡|楔)|斜面固定/.test(text)) return false;
  return /楔|动斜面|光滑水平面.*斜面|斜面.*光滑水平|三角形?(物块|滑块)|斜面体|斜面.*可移动/.test(text);
}

export function validateMechanicsMatchesPrompt(spec: SceneDiagramSpec, text: string): boolean {
  const t = text.replace(/\s/g, '');
  switch (spec?.scene) {
    case 'wedge_roller': return movingWedge(t);
    case 'fixed_incline_roller': return incline.test(t) && !movingWedge(t) && !(/弹簧/.test(t) && rolling.test(t));
    case 'cart_roller': return /小车|平板车|滑车|车厢/.test(t) && !/单摆|摆杆|摆球|摆锤/.test(t);
    case 'cart_pendulum': return /小车|平板车|滑块|滑车|车厢/.test(t) && /摆|细杆/.test(t);
    case 'pulley_roller_block': return /滑轮/.test(t) || (/绳/.test(t) && /重物|悬挂|物块/.test(t));
    case 'rod_spring_rope': return /杆/.test(t) && !impact.test(t);
    case 'pendulum_spring': return /摆/.test(t) && !/小车|平板车|滑车|车厢/.test(t);
    case 'disk_impact': return impact.test(t) && /圆盘|圆柱|飞轮|轮/.test(t) && (!/杆/.test(t) || /圆盘/.test(t));
    case 'rod_impact': return impact.test(t) && /杆/.test(t);
    case 'concave_roller': return /凹|圆弧槽|圆弧面|半圆|圆柱槽/.test(t);
    case 'scissor_jack': return /剪叉|菱形|千斤顶|四杆/.test(t);
    case 'spring_mass_damper': return /弹簧|阻尼|振动|谐振|吸振/.test(t) && !rolling.test(t);
    case 'rotating_rigid_body': return /定轴|偏心|曲柄|转子|轴承|铰链|飞轮/.test(t) && !impact.test(t);
    case 'rotating_track_slider': return /转盘|导槽|直管|细管|科氏|非惯性|牵连|转动平台/.test(t);
    case 'roller_spring': return /弹簧/.test(t) && rolling.test(t);
    default: return false;
  }
}

// Match legacy renderer geometry only with its own marker present. Arbitrary
// triangles, circles or mathematical symbols in handwritten figures are ambiguous.
function savedScene(svg: string): SceneType | undefined {
  const scene = svg.match(/data-scene=["'](\w+)["']/)?.[1] as SceneType | undefined;
  if (scene && VALID_SCENES.includes(scene)) return scene;
  if (/滑轮|pulley/i.test(svg)) return 'pulley_roller_block';
  if (/菱形|剪叉|scissor/i.test(svg)) return 'scissor_jack';
  if (/凹圆弧|圆弧槽|concave/i.test(svg)) return 'concave_roller';
  if (/wedge|楔块/i.test(svg) || (/<polygon\b/.test(svg) && />M</.test(svg) && /斜面|sc-hatch/.test(svg))) return 'wedge_roller';
  if (!svg.includes('sc-hatch')) return;
  if (/points="68,148 248,148 /.test(svg)) return 'wedge_roller';
  if (/points="160,48 234,104 160,160 86,104"/.test(svg)) return 'scissor_jack';
  if (/A 114 114 0 0 0/.test(svg)) return 'concave_roller';
  if (/cx="(?:236|216)" cy="[\d.]+" r="15"/.test(svg)) return 'pulley_roller_block';
  if (/cx="186" cy="104" r="46"/.test(svg)) return 'disk_impact';
  if (/x="76" y="117" width="148"/.test(svg)) return 'cart_roller';
  if (/x="76" y="109" width="168"/.test(svg)) return 'rod_spring_rope';
  if (/cx="148" cy="38"/.test(svg)) return 'pendulum_spring';
  if (/x="128" y="102" width="46"/.test(svg)) return 'spring_mass_damper';
}

export function diagnoseSavedDiagram(svg: string | undefined, text: string, subjectKind: string):
  { svg?: string; mismatchReason?: string } {
  const hidden = { svg: undefined, mismatchReason: '原示意图与题干结构不一致，已自动隐藏' };
  if (subjectKind === 'electrical') {
    const repaired = repairSavedCircuit(svg, text);
    return svg && !repaired ? hidden : { svg: repaired };
  }
  if (subjectKind === 'mechanics' && svg) {
    if (/ce-b|data-topology=|电阻|电容|电感|电压源|电流源/.test(svg)) return hidden;
    const scene = savedScene(svg);
    if (scene && !validateMechanicsMatchesPrompt({ scene }, text)) return hidden;
  }
  return { svg };
}

// Legacy model output is never used to rescue a rejected spec. Restrict it to
// inert SVG primitives, local references and a single document element.
function cleanRawDiagram(raw: unknown, text: string): string | undefined {
  if (typeof raw !== 'string' || raw.length > 80000 || typeof DOMParser === 'undefined' ||
      !/^\s*<svg\b[\s\S]*<\/svg>\s*$/.test(raw) || /<!|<\?/.test(raw)) return;
  const doc = new DOMParser().parseFromString(raw, 'image/svg+xml');
  const root = doc.documentElement;
  if (root.nodeName !== 'svg' || doc.querySelector('parsererror')) return;
  let count = 0;
  for (const node of doc.querySelectorAll('*')) {
    if (!/^(svg|g|defs|marker|pattern|line|path|rect|circle|ellipse|polygon|polyline|text|tspan|title|desc)$/.test(node.nodeName)) return;
    for (const attr of node.attributes) {
      if (!/^(xmlns|viewBox|width|height|x[12]?|y[12]?|dx|dy|cx|cy|r[xy]?|points|d|id|fill|stroke|opacity|stroke-width|stroke-dasharray|stroke-linecap|stroke-linejoin|font-size|font-family|font-weight|text-anchor|transform|marker-end|marker-start|refX|refY|markerWidth|markerHeight|orient|patternUnits|patternTransform|paint-order|data-scene)$/.test(attr.name)) return;
      if (/\\|\/\*|url\s*\(/i.test(attr.value) && !/^url\(#[\w-]+\)$/.test(attr.value)) return;
    }
    if (!node.closest('defs, marker, pattern') && /^(line|path|rect|circle|ellipse|polygon|polyline)$/.test(node.nodeName) &&
        node.attributes.length && /[1-9]/.test(node.outerHTML)) count++;
  }
  if (count < 3 || !root.querySelector('text')?.textContent?.trim()) return;
  return diagnoseSavedDiagram(new XMLSerializer().serializeToString(root), text, 'mechanics').svg;
}

export function questionMechanicsDiagram(rawSpec: unknown, rawSvg: unknown, text: string): string | undefined {
  if (rawSpec == null) return cleanRawDiagram(rawSvg, text);
  if (typeof rawSpec !== 'object') return;
  let spec = rawSpec as SceneDiagramSpec;
  if (spec.scene === 'wedge_roller' && incline.test(text) && !movingWedge(text.replace(/\s/g, ''))) {
    spec = { ...spec, scene: 'fixed_incline_roller',
      primaryLabel: spec.secondaryLabel || (spec.primaryLabel === 'M' ? undefined : spec.primaryLabel) };
  }
  if (spec.scene === 'disk_impact' && impact.test(text) && /杆/.test(text) && !/圆盘/.test(text)) {
    spec = { ...spec, scene: 'rod_impact' };
  }
  if (!validateMechanicsMatchesPrompt(spec, text)) return;
  if (spec.scene === 'fixed_incline_roller' || spec.scene === 'cart_roller' || spec.scene === 'wedge_roller') {
    if (/物块|滑块|木块/.test(text) && !rolling.test(text)) spec = { ...spec, bodyShape: 'block' };
    if (rolling.test(text) && !/物块|滑块|木块/.test(text)) spec = { ...spec, bodyShape: 'cylinder' };
  }
  if (spec.scene === 'roller_spring') {
    spec = { ...spec, surface: incline.test(text) ? 'incline' : 'horizontal' };
    if (/顶部|最高点|上缘/.test(text)) spec.springAttach = 'top';
    if (/圆心|中心轴/.test(text)) spec.springAttach = 'center';
  }
  if (spec.scene === 'rotating_rigid_body' && /曲柄|细杆/.test(text) && !/圆盘/.test(text)) {
    spec = { ...spec, bodyShape: 'rod' };
  }
  if (spec.scene === 'rotating_track_slider' && /转盘|圆盘/.test(text) && !spec.bodyShape) {
    spec = { ...spec, bodyShape: 'disk' };
  }
  if ((spec.scene === 'rotating_track_slider' || spec.scene === 'pendulum_spring') && !/弹簧/.test(text)) {
    spec = { ...spec, springLabel: undefined };
  }
  return parseAndRenderSceneDiagram(spec);
}
