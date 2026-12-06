/**
 * Pre-rendered involute-style mechanical gear train, pinions, skeletonized
 * mainspring barrel, and 20-tooth club-tooth Swiss escape wheel.
 *
 * Every gear is cached onto a dedicated offscreen canvas at startup so the
 * 60fps animation loop only performs fast rotated GPU-composited draws.
 */

import { GEARS, GearId, GearSpec, CAL24_FINGER_LOCAL_OFFSET } from './kinematics';
import { createOffscreenCanvas, drawRubyChaton, drawSlottedScrew } from './textures';

export interface GearSprite {
  canvas: HTMLCanvasElement;
  shadowCanvas: HTMLCanvasElement;
  /** Logical radius of the square sprite (half-width in movement units) */
  halfSize: number;
  /** Logical radius of the padded shadow sprite */
  shadowHalfSize: number;
}

export type GearSpriteCache = Record<GearId, GearSprite>;

function createPrebakedShadow(
  src: HTMLCanvasElement,
  halfSize: number,
  pxPerUnit: number,
  blurUnits: number,
  opacity = 0.56,
): { shadowCanvas: HTMLCanvasElement; shadowHalfSize: number } {
  const pad = Math.ceil(blurUnits * 2 + 4);
  const shadowHalfSize = halfSize + pad;
  const shadowScale = pxPerUnit * 0.5;
  const pxSize = Math.max(8, Math.ceil(shadowHalfSize * 2 * shadowScale));
  const c = createOffscreenCanvas(pxSize, pxSize);
  const ctx = c.getContext('2d')!;

  const offPx = pxSize + 100;
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.shadowColor = 'rgba(0, 0, 0, 1)';
  ctx.shadowBlur = Math.max(2, blurUnits * shadowScale);
  ctx.shadowOffsetX = offPx;
  ctx.shadowOffsetY = 0;
  const drawSize = halfSize * 2 * shadowScale;
  const padPx = pad * shadowScale;
  ctx.drawImage(src, padPx - offPx, padPx, drawSize, drawSize);
  ctx.restore();

  return { shadowCanvas: c, shadowHalfSize };
}

/**
 * Traces a realistic involute/epicycloidal horological gear tooth profile
 * centered at (0, 0). Tooth 0 tip is strictly centered at angle 0 so it matches
 * computeMeshingAngle() with zero phase offset.
 */
function traceInvoluteGearPath(
  ctx: CanvasRenderingContext2D,
  teeth: number,
  pitchR: number,
  mod: number,
): void {
  const addendum = mod * 0.82;
  const dedendum = mod * 1.12;
  const outerR = pitchR + addendum;
  const rootR = Math.max(2, pitchR - dedendum);

  const pitchStep = (Math.PI * 2) / teeth;
  const halfRoot = pitchStep * 0.31;
  const halfPitch = pitchStep * 0.245;
  const halfTip = pitchStep * 0.145;

  ctx.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a = i * pitchStep;
    const aRootL = a - halfRoot;
    const aPitchL = a - halfPitch;
    const aTipL = a - halfTip;
    const aTipR = a + halfTip;
    const aPitchR = a + halfPitch;
    const aRootR = a + halfRoot;
    const aValleyNext = a + pitchStep - halfRoot;

    const xRootL = Math.cos(aRootL) * rootR;
    const yRootL = Math.sin(aRootL) * rootR;

    if (i === 0) {
      ctx.moveTo(xRootL, yRootL);
    } else {
      ctx.lineTo(xRootL, yRootL);
    }

    // Left involute flank -> tip -> right involute flank -> root valley arc
    ctx.quadraticCurveTo(
      Math.cos(aPitchL) * pitchR,
      Math.sin(aPitchL) * pitchR,
      Math.cos(aTipL) * outerR,
      Math.sin(aTipL) * outerR,
    );
    ctx.lineTo(Math.cos(aTipR) * outerR, Math.sin(aTipR) * outerR);
    ctx.quadraticCurveTo(
      Math.cos(aPitchR) * pitchR,
      Math.sin(aPitchR) * pitchR,
      Math.cos(aRootR) * rootR,
      Math.sin(aRootR) * rootR,
    );

    // Smooth root valley arc to next tooth
    const aMidValley = (aRootR + aValleyNext) * 0.5;
    ctx.quadraticCurveTo(
      Math.cos(aMidValley) * (rootR * 0.992),
      Math.sin(aMidValley) * (rootR * 0.992),
      Math.cos(aValleyNext) * rootR,
      Math.sin(aValleyNext) * rootR,
    );
  }
  ctx.closePath();
}

/**
 * Draws circular satin brushed highlights across a metal gear rim/web.
 */
function drawCircularSatinRings(
  ctx: CanvasRenderingContext2D,
  innerR: number,
  outerR: number,
  isGold: boolean,
): void {
  const steps = Math.max(6, Math.floor((outerR - innerR) * 0.9));
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    const r = innerR + (outerR - innerR) * t;
    ctx.strokeStyle =
      i % 2 === 0
        ? isGold
          ? 'rgba(255, 245, 200, 0.14)'
          : 'rgba(240, 246, 255, 0.14)'
        : isGold
          ? 'rgba(72, 48, 12, 0.16)'
          : 'rgba(18, 22, 28, 0.18)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/**
 * Draws realistic anisotropic specular cross-sheen (two opposite bright cones)
 * characteristic of circular-satin brushed 18k gold watch wheels.
 */
function drawAnisotropicSheen(
  ctx: CanvasRenderingContext2D,
  radius: number,
  isGold: boolean,
): void {
  const sheen = ctx.createLinearGradient(-radius, -radius * 0.75, radius, radius * 0.75);
  if (isGold) {
    sheen.addColorStop(0.0, 'rgba(255, 246, 210, 0.36)');
    sheen.addColorStop(0.24, 'rgba(218, 178, 86, 0.04)');
    sheen.addColorStop(0.5, 'rgba(70, 46, 10, 0.24)');
    sheen.addColorStop(0.76, 'rgba(222, 184, 92, 0.05)');
    sheen.addColorStop(1.0, 'rgba(255, 244, 202, 0.34)');
  } else {
    sheen.addColorStop(0.0, 'rgba(245, 249, 255, 0.34)');
    sheen.addColorStop(0.25, 'rgba(155, 165, 180, 0.04)');
    sheen.addColorStop(0.5, 'rgba(22, 26, 34, 0.28)');
    sheen.addColorStop(0.75, 'rgba(160, 170, 185, 0.04)');
    sheen.addColorStop(1.0, 'rgba(242, 247, 255, 0.32)');
  }
  ctx.fillStyle = sheen;
  ctx.fillRect(-radius * 1.2, -radius * 1.2, radius * 2.4, radius * 2.4);
}

/**
 * Renders a spoked 18k yellow gold going-train or motion-works wheel.
 */
function renderGoldWheel(spec: GearSpec, pxPerUnit: number): { canvas: HTMLCanvasElement; halfSize: number } {
  const outerR = spec.pitchRadius + spec.module * 0.9;
  const halfSize = outerR + 6;
  const pixelSize = Math.ceil(halfSize * 2 * pxPerUnit);
  const canvas = createOffscreenCanvas(pixelSize, pixelSize);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(pxPerUnit, pxPerUnit);
  ctx.translate(halfSize, halfSize);

  const rootR = spec.pitchRadius - spec.module * 1.12;
  const rimInnerR = rootR * (spec.pitchRadius > 75 ? 0.84 : 0.78);
  const hubR = Math.max(10, spec.pitchRadius * 0.24);
  const spokes = spec.id === 'minuteWheel' || spec.id === 'hourWheel' ? 4 : 5;
  const spokeHalfAngle = spec.pitchRadius > 75 ? 0.088 : 0.13;

  // Build composite path: outer toothed gear minus pierced spoke windows
  ctx.save();
  traceInvoluteGearPath(ctx, spec.teeth, spec.pitchRadius, spec.module);

  // Cut out spoke windows using even-odd fill rule
  const windowInnerR = hubR * 1.18;
  const windowOuterR = rimInnerR;
  if (windowOuterR > windowInnerR + 5) {
    const sector = (Math.PI * 2) / spokes;
    for (let s = 0; s < spokes; s++) {
      const a0 = s * sector + spokeHalfAngle;
      const a1 = (s + 1) * sector - spokeHalfAngle;
      const innerPad = spokeHalfAngle * 1.35;
      const ai0 = s * sector + innerPad;
      const ai1 = (s + 1) * sector - innerPad;
      if (a1 > a0 + 0.06 && ai1 > ai0 + 0.04) {
        ctx.moveTo(Math.cos(a0) * windowOuterR, Math.sin(a0) * windowOuterR);
        ctx.arc(0, 0, windowOuterR, a0, a1, false);
        ctx.lineTo(Math.cos(ai1) * windowInnerR, Math.sin(ai1) * windowInnerR);
        ctx.arc(0, 0, windowInnerR, ai1, ai0, true);
        ctx.closePath();
      }
    }
  }

  // Rich 18k yellow gold radial + directional base gradient
  const baseGrad = ctx.createLinearGradient(-outerR, -outerR, outerR, outerR);
  baseGrad.addColorStop(0.0, '#F3DF9A');
  baseGrad.addColorStop(0.28, '#D7B35A');
  baseGrad.addColorStop(0.55, '#B68E37');
  baseGrad.addColorStop(0.82, '#E2C26F');
  baseGrad.addColorStop(1.0, '#85611E');
  ctx.fillStyle = baseGrad;
  ctx.fill('evenodd');

  // Clip to gear silhouette for circular satin texture and anisotropic sheen
  ctx.clip('evenodd');
  drawCircularSatinRings(ctx, hubR, rootR, true);
  drawAnisotropicSheen(ctx, outerR, true);

  // Subtle dark step bevel inside tooth root ring
  ctx.strokeStyle = 'rgba(66, 44, 10, 0.45)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, rootR - 0.6, 0, Math.PI * 2);
  ctx.stroke();

  // Bright chamfered bevel along inner rim edge
  ctx.strokeStyle = 'rgba(255, 246, 206, 0.65)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(0, 0, rimInnerR + 0.8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Crisp gold specular rim stroke around teeth
  traceInvoluteGearPath(ctx, spec.teeth, spec.pitchRadius, spec.module);
  ctx.strokeStyle = 'rgba(255, 240, 185, 0.35)';
  ctx.lineWidth = 0.7;
  ctx.stroke();

  // Machined inner recessed collar around hub
  const hubGrad = ctx.createRadialGradient(-hubR * 0.3, -hubR * 0.3, 1, 0, 0, hubR);
  hubGrad.addColorStop(0, '#FFF1C0');
  hubGrad.addColorStop(0.5, '#C8A048');
  hubGrad.addColorStop(1, '#6C4D16');
  ctx.fillStyle = hubGrad;
  ctx.beginPath();
  ctx.arc(0, 0, hubR, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(42, 28, 6, 0.55)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Steel center arbor bushing
  const bushR = Math.max(4, hubR * 0.42);
  const bushGrad = ctx.createLinearGradient(-bushR, -bushR, bushR, bushR);
  bushGrad.addColorStop(0, '#E8EEF5');
  bushGrad.addColorStop(0.5, '#8892A0');
  bushGrad.addColorStop(1, '#303640');
  ctx.fillStyle = bushGrad;
  ctx.beginPath();
  ctx.arc(0, 0, bushR, 0, Math.PI * 2);
  ctx.fill();

  // For the 24-hour calendar intermediate wheel, render the gold heart cam boss
  if (spec.id === 'cal24Wheel') {
    ctx.save();
    ctx.rotate(CAL24_FINGER_LOCAL_OFFSET);
    // Raised steel cam hub that loads the instantaneous calendar finger
    ctx.fillStyle = '#B8C1CE';
    ctx.beginPath();
    ctx.arc(0, 0, hubR * 0.82, 0, Math.PI * 2);
    ctx.fill();
    // Cam lobe pointing toward midnight trigger
    const camGrad = ctx.createLinearGradient(-12, -12, 24, 12);
    camGrad.addColorStop(0, '#F5E1A2');
    camGrad.addColorStop(0.5, '#C79F46');
    camGrad.addColorStop(1, '#7D5C1C');
    ctx.fillStyle = camGrad;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.quadraticCurveTo(22, -13, 30, 0);
    ctx.quadraticCurveTo(20, 12, 0, 10);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(40, 28, 8, 0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  return { canvas, halfSize };
}

/**
 * Renders a hardened mirror-polished stainless steel pinion.
 */
function renderSteelPinion(spec: GearSpec, pxPerUnit: number): { canvas: HTMLCanvasElement; halfSize: number } {
  const outerR = spec.pitchRadius + spec.module * 0.9;
  const halfSize = outerR + 4;
  const pixelSize = Math.ceil(halfSize * 2 * pxPerUnit);
  const canvas = createOffscreenCanvas(pixelSize, pixelSize);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(pxPerUnit, pxPerUnit);
  ctx.translate(halfSize, halfSize);

  traceInvoluteGearPath(ctx, spec.teeth, spec.pitchRadius, spec.module);
  const steelGrad = ctx.createLinearGradient(-outerR, -outerR, outerR, outerR);
  steelGrad.addColorStop(0, '#F0F4FA');
  steelGrad.addColorStop(0.35, '#B4BDC8');
  steelGrad.addColorStop(0.7, '#646D7A');
  steelGrad.addColorStop(1, '#C4CDD8');
  ctx.fillStyle = steelGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(20, 24, 30, 0.55)';
  ctx.lineWidth = 0.7;
  ctx.stroke();

  // Polished steel pinion face ring
  const faceR = Math.max(3, spec.pitchRadius - spec.module * 1.15);
  const faceGrad = ctx.createRadialGradient(-faceR * 0.3, -faceR * 0.3, 0.5, 0, 0, faceR);
  faceGrad.addColorStop(0, '#FFFFFF');
  faceGrad.addColorStop(0.6, '#8B94A2');
  faceGrad.addColorStop(1, '#3B424D');
  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.arc(0, 0, faceR, 0, Math.PI * 2);
  ctx.fill();

  return { canvas, halfSize };
}

/**
 * Renders the openworked Mainspring Barrel (96t) with visible coiled dark
 * blued-steel mainspring spiral, brushed gold toothed drum, and steel ratchet hub.
 */
function renderSkeletonBarrel(spec: GearSpec, pxPerUnit: number): { canvas: HTMLCanvasElement; halfSize: number } {
  const outerR = spec.pitchRadius + spec.module * 0.9;
  const halfSize = outerR + 6;
  const pixelSize = Math.ceil(halfSize * 2 * pxPerUnit);
  const canvas = createOffscreenCanvas(pixelSize, pixelSize);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(pxPerUnit, pxPerUnit);
  ctx.translate(halfSize, halfSize);

  const rootR = spec.pitchRadius - spec.module * 1.12;
  const drumInnerR = rootR * 0.85;
  const arborR = 30;

  // 1. Deep recessed barrel floor showing dark steel interior
  const floorGrad = ctx.createRadialGradient(0, 0, arborR * 0.6, 0, 0, drumInnerR);
  floorGrad.addColorStop(0, '#0C0F14');
  floorGrad.addColorStop(0.65, '#151921');
  floorGrad.addColorStop(1, '#090B0E');
  ctx.fillStyle = floorGrad;
  ctx.beginPath();
  ctx.arc(0, 0, drumInnerR + 2, 0, Math.PI * 2);
  ctx.fill();

  // 2. Visible coiled dark blued-steel mainspring spiral inside the drum!
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, drumInnerR - 1, 0, Math.PI * 2);
  ctx.clip();

  const turns = 11.5;
  const startR = arborR + 4;
  const endR = drumInnerR - 3;
  const totalPts = 420;

  // Metallic dark coil shadow
  ctx.beginPath();
  for (let i = 0; i <= totalPts; i++) {
    const t = i / totalPts;
    const angle = t * turns * Math.PI * 2;
    const r = startR + (endR - startR) * Math.pow(t, 0.88);
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = '#1E2734';
  ctx.lineWidth = 4.6;
  ctx.stroke();

  // Blued-steel bright top edge of the coiled mainspring ribbon
  const springGrad = ctx.createLinearGradient(-drumInnerR, -drumInnerR, drumInnerR, drumInnerR);
  springGrad.addColorStop(0.0, '#7B98BD');
  springGrad.addColorStop(0.28, '#3B506B');
  springGrad.addColorStop(0.55, '#6882A3');
  springGrad.addColorStop(0.82, '#2B3A4F');
  springGrad.addColorStop(1.0, '#8BA6C8');
  ctx.strokeStyle = springGrad;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Thin specular glint along spring coil edge
  ctx.strokeStyle = 'rgba(205, 224, 248, 0.34)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.restore();

  // 3. Outer toothed 18k gold barrel rim & 5 sculpted openworked spokes
  ctx.save();
  traceInvoluteGearPath(ctx, spec.teeth, spec.pitchRadius, spec.module);
  const spokes = 5;
  const sector = (Math.PI * 2) / spokes;
  for (let s = 0; s < spokes; s++) {
    const a0 = s * sector + 0.12;
    const a1 = (s + 1) * sector - 0.12;
    const ai0 = s * sector + 0.24;
    const ai1 = (s + 1) * sector - 0.24;
    ctx.moveTo(Math.cos(a0) * drumInnerR, Math.sin(a0) * drumInnerR);
    ctx.arc(0, 0, drumInnerR, a0, a1, false);
    ctx.lineTo(Math.cos(ai1) * arborR, Math.sin(ai1) * arborR);
    ctx.arc(0, 0, arborR, ai1, ai0, true);
    ctx.closePath();
  }

  const goldGrad = ctx.createLinearGradient(-outerR, -outerR, outerR, outerR);
  goldGrad.addColorStop(0.0, '#F5E4A6');
  goldGrad.addColorStop(0.32, '#CFA850');
  goldGrad.addColorStop(0.62, '#A17A29');
  goldGrad.addColorStop(0.85, '#E4C472');
  goldGrad.addColorStop(1.0, '#785719');
  ctx.fillStyle = goldGrad;
  ctx.fill('evenodd');

  ctx.clip('evenodd');
  drawCircularSatinRings(ctx, arborR, rootR, true);
  drawAnisotropicSheen(ctx, outerR, true);
  ctx.restore();

  // Inner chamfer bevel highlight on barrel drum
  ctx.strokeStyle = 'rgba(255, 246, 206, 0.55)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, drumInnerR + 0.7, 0, Math.PI * 2);
  ctx.stroke();

  // Sunburst brushed 904L steel central ratchet hub with 3 slotted micro-screws
  const hubGrad = ctx.createRadialGradient(-8, -8, 2, 0, 0, arborR);
  hubGrad.addColorStop(0, '#E5ECF4');
  hubGrad.addColorStop(0.45, '#9BA4B2');
  hubGrad.addColorStop(0.85, '#525A66');
  hubGrad.addColorStop(1, '#2D323A');
  ctx.fillStyle = hubGrad;
  ctx.beginPath();
  ctx.arc(0, 0, arborR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 240, 195, 0.45)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Radial sunburst lines on ratchet cap
  ctx.save();
  ctx.strokeStyle = 'rgba(240, 246, 255, 0.16)';
  ctx.lineWidth = 0.7;
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 9, Math.sin(a) * 9);
    ctx.lineTo(Math.cos(a) * (arborR - 2), Math.sin(a) * (arborR - 2));
    ctx.stroke();
  }
  ctx.restore();

  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    drawSlottedScrew(ctx, Math.cos(a) * 18, Math.sin(a) * 18, 4.2, a + 0.8);
  }
  drawSlottedScrew(ctx, 0, 0, 8.2, 0.7);

  return { canvas, halfSize };
}

/**
 * Renders the 20-tooth Swiss club-tooth Escape Wheel in mirror-polished 18k gold.
 * Teeth are raked forward in the CCW (-1) direction of rotation.
 */
function renderClubToothEscapeWheel(spec: GearSpec, pxPerUnit: number): { canvas: HTMLCanvasElement; halfSize: number } {
  const outerR = spec.pitchRadius; // 54.0
  const halfSize = outerR + 6;
  const pixelSize = Math.ceil(halfSize * 2 * pxPerUnit);
  const canvas = createOffscreenCanvas(pixelSize, pixelSize);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(pxPerUnit, pxPerUnit);
  ctx.translate(halfSize, halfSize);

  const teeth = spec.teeth; // 20
  const step = (Math.PI * 2) / teeth;
  const rimOuterR = outerR * 0.76;
  const rimInnerR = outerR * 0.65;
  const hubR = 11;

  // Trace classic Swiss club-tooth escape profile (raked CCW)
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const baseTrailing = a + step * 0.16;
    const baseLeading = a - step * 0.10;
    const clubHeelA = a - step * 0.44;
    const clubToeA = a - step * 0.56;
    const clubHeelR = outerR * 0.975;
    const clubToeR = outerR;

    const bx0 = Math.cos(baseTrailing) * rimOuterR;
    const by0 = Math.sin(baseTrailing) * rimOuterR;
    if (i === 0) ctx.moveTo(bx0, by0);
    else ctx.lineTo(bx0, by0);

    // Swept raked tooth back
    ctx.quadraticCurveTo(
      Math.cos(a - step * 0.08) * (outerR * 0.88),
      Math.sin(a - step * 0.08) * (outerR * 0.88),
      Math.cos(clubHeelA) * clubHeelR,
      Math.sin(clubHeelA) * clubHeelR,
    );
    // Flat club impulse plane (engages ruby pallet stones)
    ctx.lineTo(Math.cos(clubToeA) * clubToeR, Math.sin(clubToeA) * clubToeR);
    // Undercut locking face back to rim
    ctx.quadraticCurveTo(
      Math.cos(a - step * 0.24) * (outerR * 0.86),
      Math.sin(a - step * 0.24) * (outerR * 0.86),
      Math.cos(baseLeading) * rimOuterR,
      Math.sin(baseLeading) * rimOuterR,
    );
  }
  ctx.closePath();

  // 4 ultra-slender openworked skeleton cutouts
  const spokes = 4;
  const sector = (Math.PI * 2) / spokes;
  for (let s = 0; s < spokes; s++) {
    const a0 = s * sector + 0.12;
    const a1 = (s + 1) * sector - 0.12;
    const ai0 = s * sector + 0.28;
    const ai1 = (s + 1) * sector - 0.28;
    ctx.moveTo(Math.cos(a0) * rimInnerR, Math.sin(a0) * rimInnerR);
    ctx.arc(0, 0, rimInnerR, a0, a1, false);
    ctx.lineTo(Math.cos(ai1) * hubR, Math.sin(ai1) * hubR);
    ctx.arc(0, 0, hubR, ai1, ai0, true);
    ctx.closePath();
  }

  const grad = ctx.createLinearGradient(-outerR, -outerR, outerR, outerR);
  grad.addColorStop(0.0, '#FFF2C0');
  grad.addColorStop(0.3, '#E1BE65');
  grad.addColorStop(0.65, '#B78E35');
  grad.addColorStop(1.0, '#F5DE97');
  ctx.fillStyle = grad;
  ctx.fill('evenodd');

  ctx.strokeStyle = 'rgba(72, 48, 12, 0.55)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.restore();

  drawRubyChaton(ctx, 0, 0, 4.6, true);

  return { canvas, halfSize };
}

/**
 * Builds the entire cached offscreen sprite library for all 14 gears & pinions
 * along with pre-baked soft drop shadow sprites (zero runtime blur).
 */
export function buildGearSpriteCache(pxPerUnit: number): GearSpriteCache {
  const cache = {} as GearSpriteCache;
  for (const id of Object.keys(GEARS) as GearId[]) {
    const spec = GEARS[id];
    let base: { canvas: HTMLCanvasElement; halfSize: number };
    if (spec.kind === 'barrel') {
      base = renderSkeletonBarrel(spec, pxPerUnit);
    } else if (spec.kind === 'escape') {
      base = renderClubToothEscapeWheel(spec, pxPerUnit);
    } else if (spec.kind === 'pinion') {
      base = renderSteelPinion(spec, pxPerUnit);
    } else {
      base = renderGoldWheel(spec, pxPerUnit);
    }
    const blur = spec.kind === 'pinion' ? 4 : 7;
    const { shadowCanvas, shadowHalfSize } = createPrebakedShadow(
      base.canvas,
      base.halfSize,
      pxPerUnit,
      blur,
      0.56,
    );
    cache[id] = {
      canvas: base.canvas,
      halfSize: base.halfSize,
      shadowCanvas,
      shadowHalfSize,
    };
  }
  return cache;
}
