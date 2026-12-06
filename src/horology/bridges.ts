/**
 * Pre-rendered Caliber 3255 architectural layers:
 *  - 18k yellow gold 72-flute bezel, brushed 904L steel rehaut, outer gold minute/fifth-second track & indices
 *  - Perlage-finished skeletonized 904L stainless steel mainplate
 *  - Concentric 31-day Date ring & 7-day Weekday ring (champagne-ivory with black serif typography & indexing teeth)
 *  - Skeletonized Côtes de Genève upper bridges in both "Semi-Open" and "Full Skeleton" cutaway modes
 *  - Free-sprung 18k gold Balance Wheel rim with 8 gold Microstella timing nuts
 *  - Polished faceted 18k gold Baton Hands with Chromalight luminous inlays
 */

import {
  MOVEMENT_RADIUS,
  CALENDAR_GEOMETRY,
  ESCAPEMENT,
  GEARS,
  WEEKDAYS,
} from './kinematics';
import {
  ProceduralTextures,
  createOffscreenCanvas,
  drawRubyChaton,
  drawSlottedScrew,
} from './textures';

export interface HandSprite {
  canvas: HTMLCanvasElement;
  shadowCanvas: HTMLCanvasElement;
  /** Pivot X inside sprite (movement units) */
  originX: number;
  /** Pivot Y inside sprite (movement units) */
  originY: number;
  width: number;
  height: number;
  length: number;
  tail: number;
  baseHalfW: number;
  tipHalfW: number;
  lumeStart: number;
  lumeEnd: number;
  lumeHalfW: number;
  pipX?: number;
}

export interface RectSprite {
  canvas: HTMLCanvasElement;
  shadowCanvas: HTMLCanvasElement;
  centerX: number;
  centerY: number;
  halfW: number;
  halfH: number;
}

export interface MovementSprites {
  baseLayer: HTMLCanvasElement;
  dateRing: HTMLCanvasElement;
  dayRing: HTMLCanvasElement;
  bridgesSemiOpen: HTMLCanvasElement;
  bridgesSemiOpenShadow: HTMLCanvasElement;
  bridgesFullSkeleton: HTMLCanvasElement;
  bridgesFullSkeletonShadow: HTMLCanvasElement;
  apertureFrames: HTMLCanvasElement;
  balanceWheel: HTMLCanvasElement;
  balanceWheelShadow: HTMLCanvasElement;
  balanceBridge: RectSprite;
  hourHand: HandSprite;
  minuteHand: HandSprite;
  secondHand: HandSprite;
  /** Half-width in movement units of the full movement canvases (tightly fitted to bezel) */
  fullHalfSize: number;
  /** Half-width in movement units of the balance wheel sprite */
  balanceHalfSize: number;
}

const FULL_HALF = MOVEMENT_RADIUS + 18; // 518 units (tightly fitted to bezel + subtle drop shadow)
const BALANCE_HALF = ESCAPEMENT.balanceRadius + 14;
const BALANCE_BRIDGE_HALF_W = 152;
const BALANCE_BRIDGE_HALF_H = 52;

const SERIF_FONT =
  '"Didot", "Bodoni MT", "Garamond", "Georgia", "Times New Roman", serif';

/**
 * Helper to fill a shape with a procedural texture pattern centered at (0,0).
 */
function fillWithTexture(
  ctx: CanvasRenderingContext2D,
  tex: HTMLCanvasElement,
  sizeUnits: number,
  fillRule: CanvasFillRule = 'nonzero',
): void {
  ctx.save();
  ctx.clip(fillRule);
  ctx.drawImage(tex, -sizeUnits, -sizeUnits, sizeUnits * 2, sizeUnits * 2);
  ctx.restore();
}

/**
 * Draws a beveled chamfered edge highlight/shadow pair along the current path.
 */
function strokeAnglageBevel(
  ctx: CanvasRenderingContext2D,
  width = 2.6,
): void {
  ctx.save();
  // Crisp dark machined step wall along outer edge
  ctx.strokeStyle = 'rgba(6, 8, 12, 0.92)';
  ctx.lineWidth = width + 2.0;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Mirror-polished 45-degree chamfer bevel (anglage) catching studio highlights
  const bevGrad = ctx.createLinearGradient(-360, -360, 360, 360);
  bevGrad.addColorStop(0.0, '#FFFFFF');
  bevGrad.addColorStop(0.22, '#E4ECF5');
  bevGrad.addColorStop(0.46, '#909BA9');
  bevGrad.addColorStop(0.72, '#F4F8FD');
  bevGrad.addColorStop(0.88, '#B8C2CF');
  bevGrad.addColorStop(1.0, '#DCE4EE');
  ctx.strokeStyle = bevGrad;
  ctx.lineWidth = width;
  ctx.stroke();

  // Fine razor-bright inner specular chamfer gleam
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = Math.max(0.75, width * 0.34);
  ctx.stroke();
  ctx.restore();
}

/**
 * 1. 72-flute 18k yellow gold bezel, brushed steel rehaut, outer gold
 *    minute & 1/5th-second track, and applied faceted baton hour indices.
 */
function renderBezelAndTrack(
  textures: ProceduralTextures,
  pxPerUnit: number,
): HTMLCanvasElement {
  const pixelSize = Math.ceil(FULL_HALF * 2 * pxPerUnit);
  const canvas = createOffscreenCanvas(pixelSize, pixelSize);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(pxPerUnit, pxPerUnit);
  ctx.translate(FULL_HALF, FULL_HALF);

  const {
    bezelOuterRadius: rOut,
    bezelInnerRadius: rBezelIn,
    trackInnerRadius: rTrackIn,
  } = CALENDAR_GEOMETRY;

  // Outer case ambient drop shadow onto obsidian backdrop
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = '#0A0B0E';
  ctx.beginPath();
  ctx.arc(0, 0, rOut, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Outer brushed 904L stainless steel case rim peek (very subtle 4px edge)
  const caseGrad = ctx.createLinearGradient(-rOut, -rOut, rOut, rOut);
  caseGrad.addColorStop(0.0, '#D4DCE5');
  caseGrad.addColorStop(0.3, '#838C98');
  caseGrad.addColorStop(0.65, '#3E444D');
  caseGrad.addColorStop(1.0, '#9DA6B2');
  ctx.fillStyle = caseGrad;
  ctx.beginPath();
  ctx.arc(0, 0, rOut + 3.5, 0, Math.PI * 2);
  ctx.arc(0, 0, rOut - 2, 0, Math.PI * 2, true);
  ctx.fill();

  // 72-flute 18k yellow gold 3D triangular-ridge fluted bezel
  const flutes = 72;
  const fluteStep = (Math.PI * 2) / flutes;
  const rMid = (rOut + rBezelIn) * 0.5;
  const keyLightA = -2.35; // top-left studio key light
  const fillLightA = 0.78; // warm lower-right studio bounce

  const goldRamp = (lum: number): [number, number, number] => {
    const l = Math.max(0, Math.min(1, lum));
    if (l < 0.38) {
      const t = l / 0.38;
      return [
        Math.round(48 + (152 - 48) * t),
        Math.round(32 + (112 - 32) * t),
        Math.round(8 + (34 - 8) * t),
      ];
    }
    if (l < 0.78) {
      const t = (l - 0.38) / 0.4;
      return [
        Math.round(152 + (238 - 152) * t),
        Math.round(112 + (202 - 112) * t),
        Math.round(34 + (108 - 34) * t),
      ];
    }
    const t = (l - 0.78) / 0.22;
    return [
      Math.round(238 + (255 - 238) * t),
      Math.round(202 + (250 - 202) * t),
      Math.round(108 + (226 - 108) * t),
    ];
  };

  for (let i = 0; i < flutes; i++) {
    const a0 = i * fluteStep;
    const aPeak = a0 + fluteStep * 0.5;
    const a1 = a0 + fluteStep;

    // Two opposing steeply-sloped 3D triangular prism facets per flute
    const facets: [number, number, number, boolean][] = [
      [a0, aPeak, a0 + fluteStep * 0.25 - 1.02, false],
      [aPeak, a1, aPeak + fluteStep * 0.25 + 1.02, true],
    ];

    for (const [fa0, fa1, normalA, isRightSlope] of facets) {
      const key = Math.max(0, Math.cos(normalA - keyLightA));
      const fill = Math.max(0, Math.cos(normalA - fillLightA)) * 0.52;
      const spec = Math.pow(key, 5) * 0.75 + Math.pow(fill, 4) * 0.3;
      // Add subtle intrinsic slope contrast so every single flute reads 3D even in shadow zones
      const slopeBias = isRightSlope ? -0.09 : 0.08;
      const lum = Math.max(0.06, Math.min(1, 0.12 + slopeBias + key * 0.58 + fill * 0.34 + spec));

      const [rDark, gDark, bDark] = goldRamp(lum * 0.66);
      const [rMidC, gMidC, bMidC] = goldRamp(lum);
      const [rPeakC, gPeakC, bPeakC] = goldRamp(Math.min(1, lum * 1.18 + 0.08));

      // Tangential gradient from valley trough up to triangular ridge apex
      const x0 = Math.cos(fa0) * rMid;
      const y0 = Math.sin(fa0) * rMid;
      const x1 = Math.cos(fa1) * rMid;
      const y1 = Math.sin(fa1) * rMid;
      const fGrad = ctx.createLinearGradient(x0, y0, x1, y1);
      if (!isRightSlope) {
        fGrad.addColorStop(0.0, `rgb(${rDark}, ${gDark}, ${bDark})`);
        fGrad.addColorStop(0.55, `rgb(${rMidC}, ${gMidC}, ${bMidC})`);
        fGrad.addColorStop(1.0, `rgb(${rPeakC}, ${gPeakC}, ${bPeakC})`);
      } else {
        fGrad.addColorStop(0.0, `rgb(${rPeakC}, ${gPeakC}, ${bPeakC})`);
        fGrad.addColorStop(0.45, `rgb(${rMidC}, ${gMidC}, ${bMidC})`);
        fGrad.addColorStop(1.0, `rgb(${rDark}, ${gDark}, ${bDark})`);
      }

      ctx.fillStyle = fGrad;
      ctx.beginPath();
      ctx.arc(0, 0, rOut, fa0, fa1, false);
      ctx.arc(0, 0, rBezelIn, fa1, fa0, true);
      ctx.closePath();
      ctx.fill();
    }

    // Crisp dark V-valley groove between adjacent triangular ridges
    ctx.strokeStyle = 'rgba(34, 20, 4, 0.72)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a0) * (rBezelIn + 1.5), Math.sin(a0) * (rBezelIn + 1.5));
    ctx.lineTo(Math.cos(a0) * (rOut - 1.5), Math.sin(a0) * (rOut - 1.5));
    ctx.stroke();

    // Razor-sharp bright specular crest down each triangular flute apex
    const crestLit =
      Math.max(0, Math.cos(aPeak - keyLightA)) * 0.75 +
      Math.max(0, Math.cos(aPeak - fillLightA)) * 0.4;
    ctx.strokeStyle = `rgba(255, 250, 224, ${(0.18 + crestLit * 0.56).toFixed(3)})`;
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(Math.cos(aPeak) * (rBezelIn + 2.0), Math.sin(aPeak) * (rBezelIn + 2.0));
    ctx.lineTo(Math.cos(aPeak) * (rOut - 2.0), Math.sin(aPeak) * (rOut - 2.0));
    ctx.stroke();
  }

  // Polished 18k gold outer and inner chamfered bezel retaining shoulders
  const rimGrad = ctx.createLinearGradient(-rOut, -rOut, rOut, rOut);
  rimGrad.addColorStop(0.0, '#FFF8DA');
  rimGrad.addColorStop(0.32, '#DFBA5E');
  rimGrad.addColorStop(0.68, '#7A5716');
  rimGrad.addColorStop(1.0, '#F5DC92');

  ctx.strokeStyle = rimGrad;
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.arc(0, 0, rOut - 1.5, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 248, 214, 0.55)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(0, 0, rBezelIn + 2.6, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(28, 18, 4, 0.82)';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.arc(0, 0, rBezelIn + 0.8, 0, Math.PI * 2);
  ctx.stroke();

  // Brushed 904L stainless steel Rehaut (inner angled flange r = 428..444)
  const rRehautIn = 429;
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, rBezelIn, 0, Math.PI * 2);
  ctx.arc(0, 0, rRehautIn, 0, Math.PI * 2, true);
  fillWithTexture(ctx, textures.brushedSteel, rBezelIn, 'evenodd');
  ctx.restore();

  // Inner chamfered shadow on rehaut
  const rehautShadow = ctx.createRadialGradient(0, 0, rRehautIn, 0, 0, rBezelIn);
  rehautShadow.addColorStop(0, 'rgba(6, 8, 12, 0.72)');
  rehautShadow.addColorStop(0.45, 'rgba(20, 24, 30, 0.18)');
  rehautShadow.addColorStop(1, 'rgba(0, 0, 0, 0.55)');
  ctx.fillStyle = rehautShadow;
  ctx.beginPath();
  ctx.arc(0, 0, rBezelIn, 0, Math.PI * 2);
  ctx.arc(0, 0, rRehautIn, 0, Math.PI * 2, true);
  ctx.fill('evenodd');

  // Dark matte obsidian-anthracite outer chapter ring (r = 404..429)
  const chapterGrad = ctx.createRadialGradient(0, 0, rTrackIn, 0, 0, rRehautIn);
  chapterGrad.addColorStop(0, '#0D1015');
  chapterGrad.addColorStop(0.55, '#151921');
  chapterGrad.addColorStop(1, '#0A0C10');
  ctx.fillStyle = chapterGrad;
  ctx.beginPath();
  ctx.arc(0, 0, rRehautIn, 0, Math.PI * 2);
  ctx.arc(0, 0, rTrackIn, 0, Math.PI * 2, true);
  ctx.fill('evenodd');

  // Delicate outer 18k gold railway minute / fifth-second track
  ctx.strokeStyle = 'rgba(222, 189, 108, 0.52)';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.arc(0, 0, rRehautIn - 2.2, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(222, 189, 108, 0.36)';
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.arc(0, 0, rTrackIn + 1.5, 0, Math.PI * 2);
  ctx.stroke();

  // 300 ultra-fine fifth-second ticks & 60 crisp gold minute ticks
  for (let i = 0; i < 300; i++) {
    const a = -Math.PI / 2 + (i / 300) * Math.PI * 2;
    const isHour = i % 25 === 0;
    const isMinute = i % 5 === 0;
    if (isHour) continue; // hour indices sit at hour markers

    const r1 = rRehautIn - 3.0;
    const r0 = isMinute ? rRehautIn - 15.5 : rRehautIn - 9.0;
    ctx.strokeStyle = isMinute
      ? 'rgba(240, 212, 134, 0.92)'
      : 'rgba(204, 172, 95, 0.56)';
    ctx.lineWidth = isMinute ? 1.55 : 0.75;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.stroke();
  }

  // Outer bezel + chapter track finished; applied baton hour indices are drawn
  // on the foreground apertureFrames layer so they sit cleanly above bridges.
  return canvas;
}

/**
 * 2. Deep perlage-finished skeletonized 904L stainless steel mainplate.
 */
function renderMainplate(
  textures: ProceduralTextures,
  pxPerUnit: number,
): HTMLCanvasElement {
  const pixelSize = Math.ceil(FULL_HALF * 2 * pxPerUnit);
  const canvas = createOffscreenCanvas(pixelSize, pixelSize);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(pxPerUnit, pxPerUnit);
  ctx.translate(FULL_HALF, FULL_HALF);

  const rPlate = CALENDAR_GEOMETRY.trackInnerRadius + 2; // 406

  // Deep matte obsidian sub-case void beneath skeleton cutouts
  const voidGrad = ctx.createRadialGradient(0, 0, 20, 0, 0, rPlate);
  voidGrad.addColorStop(0, '#0D1015');
  voidGrad.addColorStop(0.7, '#090B0F');
  voidGrad.addColorStop(1, '#06070A');
  ctx.fillStyle = voidGrad;
  ctx.beginPath();
  ctx.arc(0, 0, rPlate, 0, Math.PI * 2);
  ctx.fill();

  // Sculpted openworked mainplate silhouette with circular perlage graining
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, rPlate, 0, Math.PI * 2);
  // Pierced dark skeleton recesses beneath balance wheel, escape wheel, and pallet fork
  ctx.moveTo(ESCAPEMENT.balanceX + 78, ESCAPEMENT.balanceY);
  ctx.arc(ESCAPEMENT.balanceX, ESCAPEMENT.balanceY, 78, 0, Math.PI * 2, true);

  ctx.moveTo(GEARS.escapeWheel.x + 52, GEARS.escapeWheel.y);
  ctx.arc(GEARS.escapeWheel.x, GEARS.escapeWheel.y, 52, 0, Math.PI * 2, true);

  // Sculpted open recess under upper-right calendar train
  ctx.moveTo(188, -110);
  ctx.arc(150, -110, 38, 0, Math.PI * 2, true);

  fillWithTexture(ctx, textures.perlage, rPlate, 'evenodd');
  ctx.restore();

  // Dark recessed machined gear channel (r = 333..351) so all 31 internal Date teeth read razor-sharp!
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, CALENDAR_GEOMETRY.dateInnerRadius + 1, 0, Math.PI * 2);
  ctx.arc(0, 0, CALENDAR_GEOMETRY.dayOuterRadius - 1, 0, Math.PI * 2, true);
  ctx.fillStyle = 'rgba(10, 13, 18, 0.78)';
  ctx.fill('evenodd');
  ctx.restore();

  // Stepped machined recesses (darkened circular wells for Barrel, Third, Center, Cal24)
  const wells: [number, number, number][] = [
    [GEARS.barrel.x, GEARS.barrel.y, 124],
    [GEARS.thirdWheel.x, GEARS.thirdWheel.y, 92],
    [0, 0, 114],
    [GEARS.cal24Wheel.x, GEARS.cal24Wheel.y, 102],
  ];
  for (const [wx, wy, wr] of wells) {
    ctx.save();
    ctx.fillStyle = 'rgba(10, 13, 18, 0.34)';
    ctx.beginPath();
    ctx.arc(wx, wy, wr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(235, 242, 250, 0.42)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.restore();
  }

  // Machined calendar shelf recess ring under the champagne Day & Date rings
  ctx.strokeStyle = 'rgba(235, 242, 250, 0.38)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, CALENDAR_GEOMETRY.dayInnerRadius - 14, 0, Math.PI * 2);
  ctx.stroke();

  // Beveled bright steel rims around the open balance & escape cutouts
  ctx.strokeStyle = 'rgba(242, 247, 255, 0.56)';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.arc(ESCAPEMENT.balanceX, ESCAPEMENT.balanceY, 78, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(GEARS.escapeWheel.x, GEARS.escapeWheel.y, 52, 0, Math.PI * 2);
  ctx.stroke();

  // Lower mainplate jewel bearings visible through cutouts
  drawRubyChaton(ctx, ESCAPEMENT.balanceX, ESCAPEMENT.balanceY, 8.5, false);
  drawRubyChaton(ctx, ESCAPEMENT.palletX, ESCAPEMENT.palletY, 5.2, true);

  return canvas;
}

/**
 * 3. Outer 31-Day Rotary Date Ring (champagne-ivory, black serif 1–31,
 *    31 machined inner ratchet indexing teeth).
 */
function renderDateRing(pxPerUnit: number): HTMLCanvasElement {
  const pixelSize = Math.ceil(FULL_HALF * 2 * pxPerUnit);
  const canvas = createOffscreenCanvas(pixelSize, pixelSize);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(pxPerUnit, pxPerUnit);
  ctx.translate(FULL_HALF, FULL_HALF);

  const rOut = CALENDAR_GEOMETRY.dateOuterRadius; // 400
  const rIn = CALENDAR_GEOMETRY.dateInnerRadius; // 350
  const rTooth = CALENDAR_GEOMETRY.dateInnerTeethRadius; // 343
  const rMid = (rOut + rIn) * 0.5;
  const slots = 31;
  const step = (Math.PI * 2) / slots;

  // Crisp machined 904L steel/gold inner ratchet indexing teeth (31 teeth, open center!)
  // Tooth tips at i*step + step/2, valleys at i*step (aligned with jumper beak)
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < slots; i++) {
    const a = i * step + step * 0.5;
    const aL = a - step * 0.28;
    const aTL = a - step * 0.05;
    const aTR = a + step * 0.05;
    const aR = a + step * 0.28;
    ctx.moveTo(Math.cos(aL) * (rIn + 2.2), Math.sin(aL) * (rIn + 2.2));
    ctx.lineTo(Math.cos(aTL) * rTooth, Math.sin(aTL) * rTooth);
    ctx.lineTo(Math.cos(aTR) * rTooth, Math.sin(aTR) * rTooth);
    ctx.lineTo(Math.cos(aR) * (rIn + 2.2), Math.sin(aR) * (rIn + 2.2));
    ctx.closePath();
  }
  const toothGrad = ctx.createLinearGradient(-rIn, -rIn, rIn, rIn);
  toothGrad.addColorStop(0.0, '#E8EFF6');
  toothGrad.addColorStop(0.32, '#B6BFC9');
  toothGrad.addColorStop(0.66, '#767E89');
  toothGrad.addColorStop(1.0, '#D4DCE5');
  ctx.fillStyle = toothGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(18, 22, 28, 0.82)';
  ctx.lineWidth = 1.05;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();

  // Warm champagne-ivory circular brushed date ring
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, rOut, 0, Math.PI * 2);
  ctx.arc(0, 0, rIn, 0, Math.PI * 2, true);
  const ringGrad = ctx.createLinearGradient(-rOut, -rOut, rOut, rOut);
  ringGrad.addColorStop(0.0, '#F5EEDC');
  ringGrad.addColorStop(0.32, '#EAE1CC');
  ringGrad.addColorStop(0.68, '#DDD2B9');
  ringGrad.addColorStop(1.0, '#ECE4D1');
  ctx.fillStyle = ringGrad;
  ctx.fill('evenodd');

  // Fine circular satin lines on champagne ring
  ctx.clip('evenodd');
  for (let r = rIn + 2; r < rOut; r += 2.2) {
    ctx.strokeStyle =
      Math.floor(r) % 2 === 0
        ? 'rgba(255, 252, 244, 0.28)'
        : 'rgba(130, 114, 86, 0.10)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Delicate machined edge bevels on ring
  ctx.strokeStyle = 'rgba(105, 88, 56, 0.52)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, rOut - 0.6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, rIn + 0.6, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp black luxury serif numerals 1..31 (upright when rotated to 3 o'clock = 0 rad)
  ctx.fillStyle = '#111317';
  ctx.font = `600 28px ${SERIF_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < slots; i++) {
    const a = i * step;
    const label = String(i + 1);
    ctx.save();
    ctx.rotate(a);
    ctx.translate(rMid, 0);
    // Subtle micro-divider tick between numerals
    ctx.fillText(label, 0, 1.5);
    ctx.restore();
  }

  return canvas;
}

/**
 * 4. Inner 7-Day Rotary Weekday Ring (champagne-ivory, crisp black serif
 *    MONDAY–SUNDAY curved along the arc, 28 inner star indexing teeth).
 */
function renderDayRing(pxPerUnit: number): HTMLCanvasElement {
  const pixelSize = Math.ceil(FULL_HALF * 2 * pxPerUnit);
  const canvas = createOffscreenCanvas(pixelSize, pixelSize);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(pxPerUnit, pxPerUnit);
  ctx.translate(FULL_HALF, FULL_HALF);

  const rOut = CALENDAR_GEOMETRY.dayOuterRadius; // 340
  const rIn = CALENDAR_GEOMETRY.dayInnerRadius; // 294
  const rTooth = CALENDAR_GEOMETRY.dayInnerTeethRadius; // 286
  const rMid = (rOut + rIn) * 0.5;

  // 28 crisp machined star-indexing teeth along inner circumference (4 per weekday)
  // Tooth tips at i*tStep, valleys at (i+0.5)*tStep
  const teeth = 28;
  const tStep = (Math.PI * 2) / teeth;
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a = i * tStep;
    const aL = a - tStep * 0.28;
    const aTL = a - tStep * 0.05;
    const aTR = a + tStep * 0.05;
    const aR = a + tStep * 0.28;
    ctx.moveTo(Math.cos(aL) * (rIn + 2.0), Math.sin(aL) * (rIn + 2.0));
    ctx.lineTo(Math.cos(aTL) * rTooth, Math.sin(aTL) * rTooth);
    ctx.lineTo(Math.cos(aTR) * rTooth, Math.sin(aTR) * rTooth);
    ctx.lineTo(Math.cos(aR) * (rIn + 2.0), Math.sin(aR) * (rIn + 2.0));
    ctx.closePath();
  }
  const toothGrad = ctx.createLinearGradient(-rIn, -rIn, rIn, rIn);
  toothGrad.addColorStop(0.0, '#FFF1BE');
  toothGrad.addColorStop(0.35, '#D7B359');
  toothGrad.addColorStop(0.68, '#8E6A1F');
  toothGrad.addColorStop(1.0, '#E8C872');
  ctx.fillStyle = toothGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(32, 22, 6, 0.85)';
  ctx.lineWidth = 1.05;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();

  // Warm champagne-ivory weekday ring
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, rOut, 0, Math.PI * 2);
  ctx.arc(0, 0, rIn, 0, Math.PI * 2, true);
  const ringGrad = ctx.createLinearGradient(-rOut, -rOut, rOut, rOut);
  ringGrad.addColorStop(0.0, '#F7F0DF');
  ringGrad.addColorStop(0.38, '#EDE4D0');
  ringGrad.addColorStop(0.72, '#DFD4BC');
  ringGrad.addColorStop(1.0, '#EFE7D4');
  ctx.fillStyle = ringGrad;
  ctx.fill('evenodd');

  ctx.clip('evenodd');
  for (let r = rIn + 2; r < rOut; r += 2.2) {
    ctx.strokeStyle =
      Math.floor(r) % 2 === 0
        ? 'rgba(255, 253, 246, 0.30)'
        : 'rgba(128, 112, 82, 0.11)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Hairline beveled edges
  ctx.strokeStyle = 'rgba(105, 88, 56, 0.56)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.arc(0, 0, rOut - 0.6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, rIn + 0.6, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp black luxury serif weekdays curved cleanly along each 1/7th arc
  ctx.fillStyle = '#101216';
  ctx.font = `600 22px ${SERIF_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const dayStep = (Math.PI * 2) / 7;
  for (let d = 0; d < 7; d++) {
    const word = WEEKDAYS[d];
    const centerAngle = -Math.PI / 2 + d * dayStep;
    const chars = word.split('');
    const letterSpacingPx = 1.9;
    const widths = chars.map((ch) => ctx.measureText(ch).width + letterSpacingPx);
    const totalArcPx = widths.reduce((sum, w) => sum + w, 0) - letterSpacingPx;
    const totalArcRad = totalArcPx / rMid;

    let cursorRad = centerAngle - totalArcRad * 0.5;
    for (let c = 0; c < chars.length; c++) {
      const charHalfRad = (widths[c] - letterSpacingPx) / (2 * rMid);
      const a = cursorRad + charHalfRad;
      ctx.save();
      ctx.rotate(a + Math.PI / 2);
      ctx.fillText(chars[c], 0, -rMid + 1);
      ctx.restore();
      cursorRad += widths[c] / rMid;
    }

    // Subtle hairline dot divider between weekdays
    const sepA = centerAngle + dayStep * 0.5;
    ctx.fillStyle = 'rgba(120, 102, 68, 0.45)';
    ctx.beginPath();
    ctx.arc(Math.cos(sepA) * rMid, Math.sin(sepA) * rMid, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#101216';
  }

  return canvas;
}

/**
 * Traces the sculpted skeletonized upper train & barrel bridge silhouette.
 * In Full Skeleton mode, arms are ultra-slender haute-horlogerie ribs;
 * in Semi-Open mode, bridges are wider architectural Côtes de Genève sweeps.
 */
function renderSkeletonBridges(
  textures: ProceduralTextures,
  pxPerUnit: number,
  fullSkeleton: boolean,
): HTMLCanvasElement {
  const pixelSize = Math.ceil(FULL_HALF * 2 * pxPerUnit);
  const canvas = createOffscreenCanvas(pixelSize, pixelSize);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(pxPerUnit, pxPerUnit);
  ctx.translate(FULL_HALF, FULL_HALF);

  const armW = fullSkeleton ? 14 : 24;

  // 1. In Semi-Open mode, render a sculpted openworked satin 904L stainless steel
  //    peripheral bridge ring framing the calendar apertures while leaving wide
  //    skeleton windows exposing the inner Date & Day teeth, jumper springs, and
  //    5–7 o'clock escapement.
  if (!fullSkeleton) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, CALENDAR_GEOMETRY.trackInnerRadius + 1, 0, Math.PI * 2);
    ctx.arc(0, 0, CALENDAR_GEOMETRY.dayInnerRadius - 2, 0, Math.PI * 2, true);

    const cutouts: [number, number, number, number][] = [
      // 12 o'clock Day arc cutout (exposes full weekday cleanly)
      [CALENDAR_GEOMETRY.dayInnerRadius - 1, CALENDAR_GEOMETRY.dayOuterRadius + 1, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45],
      // 3 o'clock Date window cutout
      [CALENDAR_GEOMETRY.dateInnerRadius - 1, CALENDAR_GEOMETRY.dateOuterRadius + 1, -0.14, 0.14],
      // Openworked inspection window: upper-right (1:15..2:30) exposing 24h driving finger & calendar teeth
      [CALENDAR_GEOMETRY.dayInnerRadius - 1, CALENDAR_GEOMETRY.dateOuterRadius - 6, -0.96, -0.22],
      // Openworked inspection window: lower-right (3:45..5:45) exposing ruby-tipped Date jumper spring & teeth
      [CALENDAR_GEOMETRY.dayInnerRadius - 1, CALENDAR_GEOMETRY.dateOuterRadius - 6, 0.22, 1.46],
      // Openworked inspection window: lower-left (6:15..8:45)
      [CALENDAR_GEOMETRY.dayInnerRadius - 1, CALENDAR_GEOMETRY.dateOuterRadius - 6, 1.68, 2.94],
      // Openworked inspection window: upper-left (9:20..10:45) exposing Day jumper spring & teeth
      [CALENDAR_GEOMETRY.dayInnerRadius - 1, CALENDAR_GEOMETRY.dateOuterRadius - 6, -2.96, -2.14],
    ];

    for (const [r0, r1, a0, a1] of cutouts) {
      ctx.moveTo(Math.cos(a0) * r1, Math.sin(a0) * r1);
      ctx.arc(0, 0, r1, a0, a1, false);
      ctx.lineTo(Math.cos(a1) * r0, Math.sin(a1) * r0);
      ctx.arc(0, 0, r0, a1, a0, true);
      ctx.closePath();
    }

    // Authentic bright satin-brushed 904L stainless steel Côtes de Genève finish
    ctx.save();
    ctx.clip('evenodd');
    ctx.drawImage(textures.cotesDeGeneve, -410, -410, 820, 820);
    const steelSheen = ctx.createLinearGradient(-400, -400, 400, 400);
    steelSheen.addColorStop(0.0, 'rgba(255, 255, 255, 0.12)');
    steelSheen.addColorStop(0.5, 'rgba(200, 210, 222, 0.02)');
    steelSheen.addColorStop(1.0, 'rgba(28, 34, 44, 0.18)');
    ctx.fillStyle = steelSheen;
    ctx.fillRect(-410, -410, 820, 820);
    ctx.restore();

    strokeAnglageBevel(ctx, 2.3);
    ctx.restore();
  }

  // 2. Sculpted Skeletonized Going-Train & Barrel Bridges (True 904L Steel + Mirror Anglage)
  const buildBridgeRibsPath = () => {
    ctx.beginPath();

    const bx = GEARS.barrel.x;
    const by = GEARS.barrel.y;
    const tx = GEARS.thirdWheel.x;
    const ty = GEARS.thirdWheel.y;
    const ex = GEARS.escapeWheel.x;
    const ey = GEARS.escapeWheel.y;
    const mx = GEARS.minuteWheel.x;
    const my = GEARS.minuteWheel.y;
    const cx24 = GEARS.cal24Wheel.x;
    const cy24 = GEARS.cal24Wheel.y;

    const addStrut = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      w1: number,
      w2: number,
      curveOffset = 0,
    ) => {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const midX = (x1 + x2) * 0.5 + nx * curveOffset;
      const midY = (y1 + y2) * 0.5 + ny * curveOffset;
      const midW = (w1 + w2) * 0.36;

      ctx.moveTo(x1 + nx * w1, y1 + ny * w1);
      ctx.quadraticCurveTo(midX + nx * midW, midY + ny * midW, x2 + nx * w2, y2 + ny * w2);
      ctx.lineTo(x2 - nx * w2, y2 - ny * w2);
      ctx.quadraticCurveTo(midX - nx * midW, midY - ny * midW, x1 - nx * w1, y1 - ny * w1);
      ctx.closePath();
    };

    const addBoss = (x: number, y: number, r: number) => {
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
    };

    // 1. Barrel anchor strut (10:30 edge -> Barrel hub -> Center)
    addStrut(-218, -212, bx, by, armW * 0.85, armW * 0.88, -12);
    addStrut(bx, by, 0, 0, armW * 0.72, armW * 0.84, 14);
    addBoss(bx, by, fullSkeleton ? 16 : 23);

    // 2. Third wheel bridge arm (~8:15 edge -> Third arbor -> Center)
    addStrut(-270, 114, tx, ty, armW * 0.8, armW * 0.76, 10);
    addStrut(tx, ty, 0, 0, armW * 0.66, armW * 0.76, -12);
    addBoss(tx, ty, fullSkeleton ? 15 : 21);

    // 3. Sleek Escape Wheel cock entering from ~3:45 rim so 4:30–7:00 stays 100% OPEN!
    addStrut(268, 92, ex, ey, armW * 0.62, armW * 0.54, -12);
    addBoss(ex, ey, fullSkeleton ? 12 : 14.5);

    // 4. Motion works & 24h calendar bridge arms
    if (!fullSkeleton) {
      addStrut(0, 0, mx, my, armW * 0.62, armW * 0.6, -6);
      addStrut(mx, my, -38, -284, armW * 0.6, armW * 0.72, 10);
      addStrut(0, 0, cx24, cy24, armW * 0.6, armW * 0.62, 12);
      addStrut(cx24, cy24, 266, -112, armW * 0.62, armW * 0.74, -10);
      addBoss(mx, my, 15);
      addBoss(cx24, cy24, 17);
    } else {
      addStrut(mx, my, -36, -286, 8.5, 11, 8);
      addStrut(cx24, cy24, 266, -112, 9.0, 11.5, -8);
      addBoss(mx, my, 11);
      addBoss(cx24, cy24, 13);
    }

    // Center arbor sculpted bridge boss
    addBoss(0, 0, fullSkeleton ? 20 : 27);
  };

  // Fill bridges with bright satin-brushed 904L stainless steel Côtes de Genève
  ctx.save();
  buildBridgeRibsPath();
  fillWithTexture(ctx, textures.cotesDeGeneve, 420);
  ctx.restore();

  // Mirror-beveled chamfered anglage edges along every rib
  ctx.save();
  buildBridgeRibsPath();
  strokeAnglageBevel(ctx, fullSkeleton ? 2.0 : 2.5);
  ctx.restore();

  // 3. Synthetic crimson ruby bearings set in 18k gold chatons at every arbor
  drawRubyChaton(ctx, GEARS.thirdWheel.x, GEARS.thirdWheel.y, 7.6, true);
  drawRubyChaton(ctx, GEARS.escapeWheel.x, GEARS.escapeWheel.y, 6.2, true);
  drawRubyChaton(ctx, GEARS.minuteWheel.x, GEARS.minuteWheel.y, 5.5, true);
  drawRubyChaton(ctx, GEARS.cal24Wheel.x, GEARS.cal24Wheel.y, 6.8, true);
  drawRubyChaton(ctx, 0, 0, 10.5, false);

  // 4. Mirror-polished bevel-slotted 904L steel bridge screws
  const screws: [number, number, number, number][] = [
    [-204, -198, 7.5, 0.42],
    [-248, 104, 7.2, 1.15],
    [244, 84, 6.5, -0.55],
    [-34, -264, 6.2, 0.88],
    [246, -104, 6.8, -0.25],
    [GEARS.barrel.x - 16, GEARS.barrel.y - 16, 5.2, 0.65],
  ];
  for (const [sx, sy, sr, sa] of screws) {
    drawSlottedScrew(ctx, sx, sy, sr, sa);
  }

  return canvas;
}

/**
 * 5. Sculpted horizontal Caliber 3255 Balance Bridge across 6 o'clock (y = 186),
 *    tightly sized to its bounding box to minimize GPU texture VRAM.
 */
function renderBalanceBridge(
  textures: ProceduralTextures,
  pxPerUnit: number,
): RectSprite {
  const halfW = BALANCE_BRIDGE_HALF_W;
  const halfH = BALANCE_BRIDGE_HALF_H;
  const pxW = Math.max(8, Math.ceil(halfW * 2 * pxPerUnit));
  const pxH = Math.max(8, Math.ceil(halfH * 2 * pxPerUnit));
  const canvas = createOffscreenCanvas(pxW, pxH);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(pxPerUnit, pxPerUnit);
  ctx.translate(halfW, halfH);

  const bx = 0;
  const by = 0;

  const traceBridge = () => {
    ctx.beginPath();
    // Sleek Rolex double-anchored horizontal traverse balance bridge (leaves upper escapement unobstructed)
    ctx.moveTo(bx - 114, by - 11.5);
    ctx.quadraticCurveTo(bx - 60, by - 7.0, bx - 20, by - 13.5);
    ctx.arc(bx, by, 20.5, -Math.PI * 0.78, -Math.PI * 0.22, false);
    ctx.quadraticCurveTo(bx + 60, by - 7.0, bx + 114, by - 11.5);
    ctx.quadraticCurveTo(bx + 124, by, bx + 114, by + 11.5);
    ctx.quadraticCurveTo(bx + 60, by + 7.0, bx + 20, by + 13.5);
    ctx.arc(bx, by, 20.5, Math.PI * 0.22, Math.PI * 0.78, false);
    ctx.quadraticCurveTo(bx - 60, by + 7.0, bx - 114, by + 11.5);
    ctx.quadraticCurveTo(bx - 124, by, bx - 114, by - 11.5);
    ctx.closePath();
  };

  // Fill with bright satin 904L steel Côtes de Genève
  ctx.save();
  traceBridge();
  ctx.clip();
  ctx.drawImage(
    textures.cotesDeGeneve,
    -420 - ESCAPEMENT.balanceX,
    -420 - ESCAPEMENT.balanceY,
    840,
    840,
  );
  ctx.restore();

  // Mirror-polished anglage bevel
  ctx.save();
  traceBridge();
  strokeAnglageBevel(ctx, 2.2);
  ctx.restore();

  // Gold hairspring stud holder arm extending slightly upward-left
  ctx.save();
  const studGrad = ctx.createLinearGradient(bx - 40, by - 25, bx - 12, by - 5);
  studGrad.addColorStop(0, '#FFF1BE');
  studGrad.addColorStop(0.5, '#CFA64C');
  studGrad.addColorStop(1, '#7D5B1C');
  ctx.fillStyle = studGrad;
  ctx.beginPath();
  ctx.roundRect(bx - 44, by - 23, 14, 8.5, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(30, 20, 6, 0.7)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.restore();

  // Twin height-adjustment screws on left & right feet (signature Rolex traverse bridge!)
  drawSlottedScrew(ctx, bx - 104, by, 6.8, 0.35);
  drawSlottedScrew(ctx, bx + 104, by, 6.8, -0.45);

  // Gold Microstella-style Paraflex shock absorber spring + central crimson ruby jewel
  ctx.save();
  ctx.strokeStyle = '#E6C36B';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(bx, by, 16, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  drawRubyChaton(ctx, bx, by, 9.5, true);

  return {
    canvas,
    shadowCanvas: bakeRectShadow(canvas, halfW * 2, halfH * 2, pxPerUnit, 13, 0.84),
    centerX: ESCAPEMENT.balanceX,
    centerY: ESCAPEMENT.balanceY,
    halfW,
    halfH,
  };
}

/**
 * 6. Gold-framed reading apertures at 12 o'clock (Day Arc) and 3 o'clock (Date Window).
 */
function renderApertureFrames(pxPerUnit: number): HTMLCanvasElement {
  const pixelSize = Math.ceil(FULL_HALF * 2 * pxPerUnit);
  const canvas = createOffscreenCanvas(pixelSize, pixelSize);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(pxPerUnit, pxPerUnit);
  ctx.translate(FULL_HALF, FULL_HALF);

  const goldBevel = (x0: number, y0: number, x1: number, y1: number) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0.0, '#FFF4C6');
    g.addColorStop(0.32, '#DFBA60');
    g.addColorStop(0.68, '#8E6820');
    g.addColorStop(1.0, '#F4DC91');
    return g;
  };

  // A) 12 o'clock Full Day Arc Frame (curved gold aperture)
  const rDayIn = CALENDAR_GEOMETRY.dayInnerRadius - 2;
  const rDayOut = CALENDAR_GEOMETRY.dayOuterRadius + 2;
  const halfArc = 0.445; // ~25.5 deg each side (frames WEDNESDAY comfortably)
  const a0 = -Math.PI / 2 - halfArc;
  const a1 = -Math.PI / 2 + halfArc;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;

  // Outer gold bezel frame around Day arc
  ctx.beginPath();
  ctx.arc(0, 0, rDayOut + 5, a0 - 0.02, a1 + 0.02, false);
  ctx.arc(0, 0, rDayIn - 5, a1 + 0.02, a0 - 0.02, true);
  ctx.closePath();

  // Inner aperture opening
  ctx.moveTo(Math.cos(a0) * rDayOut, Math.sin(a0) * rDayOut);
  ctx.arc(0, 0, rDayOut, a0, a1, false);
  ctx.arc(0, 0, rDayIn, a1, a0, true);
  ctx.closePath();

  ctx.fillStyle = goldBevel(-140, -350, 140, -280);
  ctx.fill('evenodd');
  ctx.restore();

  // Crisp inner chamfer shadow inside Day arc frame
  ctx.strokeStyle = 'rgba(32, 22, 6, 0.68)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, rDayOut, a0, a1, false);
  ctx.arc(0, 0, rDayIn, a1, a0, true);
  ctx.closePath();
  ctx.stroke();

  // B) 3 o'clock Date Window Gold Beveled Frame
  const dx = 375;
  const dy = 0;
  const winW = 54;
  const winH = 44;
  const framePad = 5.5;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.76)';
  ctx.shadowBlur = 9;
  ctx.shadowOffsetX = 2;
  ctx.shadowOffsetY = 4;

  ctx.beginPath();
  ctx.roundRect(
    dx - winW / 2 - framePad,
    dy - winH / 2 - framePad,
    winW + framePad * 2,
    winH + framePad * 2,
    6,
  );
  ctx.roundRect(dx - winW / 2, dy - winH / 2, winW, winH, 3);
  ctx.fillStyle = goldBevel(dx - 35, dy - 30, dx + 35, dy + 30);
  ctx.fill('evenodd');
  ctx.restore();

  // Inner beveled recess edge around date aperture
  ctx.strokeStyle = 'rgba(35, 24, 7, 0.75)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(dx - winW / 2, dy - winH / 2, winW, winH, 3);
  ctx.stroke();

  // C) Applied faceted 18k yellow gold baton hour indices with vintage warm-cream lume inlays
  //    (rendered on this foreground layer so they float crisply above bridges & rings)
  const rRehautIn = 429;
  for (let h = 0; h < 12; h++) {
    const a = -Math.PI / 2 + (h / 12) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);

    if (h === 0) {
      // 12 o'clock applied gold coronet + vintage warm-cream luminous pip accent
      ctx.save();
      ctx.translate(417.5, 0);
      ctx.rotate(Math.PI / 2);
      const cGrad = ctx.createLinearGradient(-10, -10, 10, 10);
      cGrad.addColorStop(0, '#FFF5CC');
      cGrad.addColorStop(0.5, '#D8B355');
      cGrad.addColorStop(1, '#86621C');
      ctx.fillStyle = cGrad;
      ctx.beginPath();
      ctx.moveTo(-6, 7);
      ctx.lineTo(-9.5, -3.5);
      ctx.lineTo(-4.2, 2.5);
      ctx.lineTo(-4.5, -6.5);
      ctx.lineTo(-1.2, 1.5);
      ctx.lineTo(0, -8.5);
      ctx.lineTo(1.2, 1.5);
      ctx.lineTo(4.5, -6.5);
      ctx.lineTo(4.2, 2.5);
      ctx.lineTo(9.5, -3.5);
      ctx.lineTo(6, 7);
      ctx.closePath();
      ctx.fill();
      const tips: [number, number][] = [
        [-9.5, -4.5],
        [-4.5, -7.5],
        [0, -9.5],
        [4.5, -7.5],
        [9.5, -4.5],
      ];
      for (const [tx, ty] of tips) {
        ctx.beginPath();
        ctx.arc(tx, ty, 1.45, 0, Math.PI * 2);
        ctx.fill();
      }
      // Subtle vintage cream lume jewel inlay centered inside 12 o'clock coronet base
      ctx.fillStyle = '#F2EAD2';
      ctx.beginPath();
      ctx.ellipse(0, 4.3, 3.8, 1.9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(40, 26, 6, 0.65)';
      ctx.lineWidth = 0.6;
      ctx.stroke();
      ctx.restore();
    } else if (h === 3) {
      ctx.fillStyle = '#E5C56F';
      ctx.fillRect(410, -2.8, 13, 5.6);
      ctx.strokeStyle = 'rgba(40, 26, 6, 0.72)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(410, -2.8, 13, 5.6);
      // Warm-cream vintage lume strip inside 3 o'clock marker
      ctx.fillStyle = '#F2EAD2';
      ctx.fillRect(411.8, -1.35, 9.4, 2.7);
    } else {
      const isMajor = h === 6 || h === 9;
      const len = isMajor ? 33 : 27;
      const halfW = isMajor ? 5.6 : 4.6;
      const xEnd = rRehautIn - 5;
      const xStart = xEnd - len;

      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
      ctx.shadowBlur = 5;
      ctx.shadowOffsetX = 1.5;
      ctx.shadowOffsetY = 2.5;
      ctx.fillStyle = '#2A1D06';
      ctx.fillRect(xStart, -halfW, len, halfW * 2);
      ctx.restore();

      const topGrad = ctx.createLinearGradient(xStart, -halfW, xEnd, 0);
      topGrad.addColorStop(0, '#FFF2C0');
      topGrad.addColorStop(0.55, '#DFBC64');
      topGrad.addColorStop(1, '#B89038');
      ctx.fillStyle = topGrad;
      ctx.fillRect(xStart, -halfW, len, halfW);

      const botGrad = ctx.createLinearGradient(xStart, 0, xEnd, halfW);
      botGrad.addColorStop(0, '#B9923A');
      botGrad.addColorStop(0.6, '#84611D');
      botGrad.addColorStop(1, '#D7B359');
      ctx.fillStyle = botGrad;
      ctx.fillRect(xStart, 0, len, halfW);

      ctx.strokeStyle = 'rgba(255, 246, 206, 0.58)';
      ctx.lineWidth = 0.75;
      ctx.strokeRect(xStart, -halfW, len, halfW * 2);

      // Unlit warm-cream vintage radium lume inlay
      const lumePad = 3.2;
      const lumeHalfW = halfW * 0.48;
      const lumeGrad = ctx.createLinearGradient(
        xStart + lumePad,
        -lumeHalfW,
        xStart + lumePad,
        lumeHalfW,
      );
      lumeGrad.addColorStop(0.0, '#FBF6E6');
      lumeGrad.addColorStop(0.55, '#EFE5C8');
      lumeGrad.addColorStop(1.0, '#D4C59E');
      ctx.fillStyle = lumeGrad;
      ctx.fillRect(xStart + lumePad, -lumeHalfW, len - lumePad * 2, lumeHalfW * 2);
    }

    ctx.restore();
  }

  return canvas;
}

/**
 * 7. Free-sprung 18k yellow gold Balance Wheel sprite with 8 Microstella timing nuts
 *    and ruby impulse roller jewel (rotates smoothly at 4 Hz around ESCAPEMENT.balanceX/Y).
 */
function renderBalanceWheel(pxPerUnit: number): HTMLCanvasElement {
  const pixelSize = Math.ceil(BALANCE_HALF * 2 * pxPerUnit);
  const canvas = createOffscreenCanvas(pixelSize, pixelSize);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(pxPerUnit, pxPerUnit);
  ctx.translate(BALANCE_HALF, BALANCE_HALF);

  const rOut = ESCAPEMENT.balanceRadius; // 104
  const rIn = rOut - 12.5;
  const hubR = 14;

  // 4 aerodynamic tapered 18k gold spokes + outer rim
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, rOut, 0, Math.PI * 2);
  ctx.arc(0, 0, rIn, 0, Math.PI * 2, true);

  const goldGrad = ctx.createLinearGradient(-rOut, -rOut, rOut, rOut);
  goldGrad.addColorStop(0.0, '#FFF5C8');
  goldGrad.addColorStop(0.28, '#DFBB60');
  goldGrad.addColorStop(0.58, '#A67E2B');
  goldGrad.addColorStop(0.84, '#E8C874');
  goldGrad.addColorStop(1.0, '#7A5818');
  ctx.fillStyle = goldGrad;
  ctx.fill('evenodd');

  // Rim bright specular bevel rings
  ctx.strokeStyle = 'rgba(255, 248, 215, 0.72)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, rOut - 1.2, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(65, 44, 10, 0.58)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(0, 0, rIn + 0.8, 0, Math.PI * 2);
  ctx.stroke();

  // 4 slender tapered spokes
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 2 + Math.PI / 4);
    const sGrad = ctx.createLinearGradient(0, -4, 0, 4);
    sGrad.addColorStop(0, '#FFF2C0');
    sGrad.addColorStop(0.5, '#C9A148');
    sGrad.addColorStop(1, '#78561A');
    ctx.fillStyle = sGrad;
    ctx.beginPath();
    ctx.moveTo(hubR - 2, -4.2);
    ctx.lineTo(rIn + 2, -2.5);
    ctx.lineTo(rIn + 2, 2.5);
    ctx.lineTo(hubR - 2, 4.2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 8 Rolex-style Microstella gold star timing nuts recessed along the inner rim!
  const nutAngles = [
    0.26, -0.26,
    Math.PI / 2 + 0.26, Math.PI / 2 - 0.26,
    Math.PI + 0.26, Math.PI - 0.26,
    -Math.PI / 2 + 0.26, -Math.PI / 2 - 0.26,
  ];
  for (let i = 0; i < nutAngles.length; i++) {
    const a = nutAngles[i];
    const isLarge = i % 2 === 0;
    const nutLen = isLarge ? 7.5 : 5.5;
    const nutW = isLarge ? 5.2 : 4.2;
    ctx.save();
    ctx.rotate(a);
    ctx.translate(rIn - nutLen * 0.45, 0);

    const nGrad = ctx.createLinearGradient(-nutLen / 2, -nutW / 2, nutLen / 2, nutW / 2);
    nGrad.addColorStop(0, '#FFF7D6');
    nGrad.addColorStop(0.5, '#D4AC4E');
    nGrad.addColorStop(1, '#6E4D14');
    ctx.fillStyle = nGrad;
    ctx.beginPath();
    ctx.roundRect(-nutLen / 2, -nutW / 2, nutLen, nutW, 1.5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(42, 28, 6, 0.72)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.restore();
  }

  // Central balance staff collet
  const colGrad = ctx.createRadialGradient(-3, -3, 1, 0, 0, hubR);
  colGrad.addColorStop(0, '#FFF3C4');
  colGrad.addColorStop(0.6, '#C8A048');
  colGrad.addColorStop(1, '#684915');
  ctx.fillStyle = colGrad;
  ctx.beginPath();
  ctx.arc(0, 0, hubR, 0, Math.PI * 2);
  ctx.fill();

  // Crimson ruby impulse roller pin mounted on the roller table (engages pallet fork!)
  const rollerAngle = Math.atan2(
    ESCAPEMENT.palletY - ESCAPEMENT.balanceY,
    ESCAPEMENT.palletX - ESCAPEMENT.balanceX,
  );
  ctx.fillStyle = '#FF386C';
  ctx.beginPath();
  ctx.arc(
    Math.cos(rollerAngle) * 14.5,
    Math.sin(rollerAngle) * 14.5,
    2.8,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  ctx.restore();
  return canvas;
}

/**
 * 8. Faceted 18k yellow gold Baton Hands (Hour, Minute) with unlit warm-cream
 *    vintage lume center inlays, rendered into tightly sized rectangular sprites
 *    along +X (angle = 0) for minimal VRAM overhead.
 */
function renderBatonHand(
  pxPerUnit: number,
  length: number,
  tail: number,
  baseHalfW: number,
  tipHalfW: number,
  lumeStart: number,
  lumeEnd: number,
  shadowBlurUnits: number,
  shadowOpacity: number,
): HandSprite {
  const padX = 22;
  const width = tail + length + padX * 2;
  const height = 68;
  const originX = tail + padX;
  const originY = height * 0.5;

  const pxW = Math.max(8, Math.ceil(width * pxPerUnit));
  const pxH = Math.max(8, Math.ceil(height * pxPerUnit));
  const canvas = createOffscreenCanvas(pxW, pxH);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(pxPerUnit, pxPerUnit);
  ctx.translate(originX, originY);

  // Crisp dark micro-edge outline so gold hands maintain instant legibility over bright steel & gold gears
  ctx.fillStyle = 'rgba(12, 8, 2, 0.94)';
  ctx.beginPath();
  ctx.moveTo(-tail - 1.8, -baseHalfW * 0.74 - 1.3);
  ctx.lineTo(0, -baseHalfW - 1.3);
  ctx.lineTo(length - 10, -tipHalfW - 1.3);
  ctx.lineTo(length + 2.0, 0);
  ctx.lineTo(length - 10, tipHalfW + 1.3);
  ctx.lineTo(0, baseHalfW + 1.3);
  ctx.lineTo(-tail - 1.8, baseHalfW * 0.74 + 1.3);
  ctx.closePath();
  ctx.fill();

  // Sharp sunlit upper facet of mirror-polished 18k yellow gold hand
  const upperGrad = ctx.createLinearGradient(-tail, -baseHalfW, length, 0);
  upperGrad.addColorStop(0.0, '#FFF5C4');
  upperGrad.addColorStop(0.32, '#FFFCE6');
  upperGrad.addColorStop(0.72, '#EBC86E');
  upperGrad.addColorStop(1.0, '#FFF7D4');
  ctx.fillStyle = upperGrad;
  ctx.beginPath();
  ctx.moveTo(-tail, -baseHalfW * 0.74);
  ctx.lineTo(0, -baseHalfW);
  ctx.lineTo(length - 10.5, -tipHalfW);
  ctx.lineTo(length, 0);
  ctx.lineTo(-tail, 0);
  ctx.closePath();
  ctx.fill();

  // Sharp burnished lower facet (high-contrast Rolex faceted dauphine/baton ridge!)
  const lowerGrad = ctx.createLinearGradient(-tail, 0, length, baseHalfW);
  lowerGrad.addColorStop(0.0, '#8A641A');
  lowerGrad.addColorStop(0.42, '#B68C32');
  lowerGrad.addColorStop(0.82, '#5F410C');
  lowerGrad.addColorStop(1.0, '#9E7622');
  ctx.fillStyle = lowerGrad;
  ctx.beginPath();
  ctx.moveTo(-tail, 0);
  ctx.lineTo(length, 0);
  ctx.lineTo(length - 10.5, tipHalfW);
  ctx.lineTo(0, baseHalfW);
  ctx.lineTo(-tail, baseHalfW * 0.74);
  ctx.closePath();
  ctx.fill();

  // Razor-sharp gleaming specular center ridge along gold spine
  ctx.strokeStyle = 'rgba(255, 252, 232, 0.72)';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(-tail + 4, 0);
  ctx.lineTo(length - 2, 0);
  ctx.stroke();

  // Unlit warm-cream vintage radium lume center inlay with dark micro-bezel channel
  const lumeHalfW = baseHalfW * 0.54;
  ctx.save();
  const lumeGrad = ctx.createLinearGradient(lumeStart, -lumeHalfW, lumeStart, lumeHalfW);
  lumeGrad.addColorStop(0.0, '#FCF7E8');
  lumeGrad.addColorStop(0.55, '#F0E6CA');
  lumeGrad.addColorStop(1.0, '#D4C69F');
  ctx.fillStyle = lumeGrad;
  ctx.beginPath();
  ctx.roundRect(lumeStart, -lumeHalfW, lumeEnd - lumeStart, lumeHalfW * 2, lumeHalfW * 0.55);
  ctx.fill();
  ctx.strokeStyle = 'rgba(32, 20, 4, 0.74)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.restore();

  // Center gold boss collar
  const hubR = baseHalfW * 1.48;
  const hubGrad = ctx.createRadialGradient(-hubR * 0.3, -hubR * 0.3, 1, 0, 0, hubR);
  hubGrad.addColorStop(0, '#FFF8DA');
  hubGrad.addColorStop(0.55, '#D4AC4E');
  hubGrad.addColorStop(1, '#644410');
  ctx.fillStyle = hubGrad;
  ctx.beginPath();
  ctx.arc(0, 0, hubR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(18, 12, 3, 0.85)';
  ctx.lineWidth = 1.0;
  ctx.stroke();

  return {
    canvas,
    shadowCanvas: bakeRectShadow(canvas, width, height, pxPerUnit, shadowBlurUnits, shadowOpacity),
    originX,
    originY,
    width,
    height,
    length,
    tail,
    baseHalfW,
    tipHalfW,
    lumeStart,
    lumeEnd,
    lumeHalfW,
  };
}

/**
 * Slender polished 18k gold baton/lollipop Center Seconds Hand (tight rectangular sprite).
 */
function renderSecondsHand(pxPerUnit: number): HandSprite {
  const length = 414;
  const tail = 104;
  const pipX = 282;
  const padX = 24;
  const width = tail + length + padX * 2;
  const height = 56;
  const originX = tail + padX;
  const originY = height * 0.5;

  const pxW = Math.max(8, Math.ceil(width * pxPerUnit));
  const pxH = Math.max(8, Math.ceil(height * pxPerUnit));
  const canvas = createOffscreenCanvas(pxW, pxH);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(pxPerUnit, pxPerUnit);
  ctx.translate(originX, originY);

  // Slender tapered needle body
  const grad = ctx.createLinearGradient(-tail, -4, length, 4);
  grad.addColorStop(0.0, '#D4AC4F');
  grad.addColorStop(0.3, '#FFF4C4');
  grad.addColorStop(0.65, '#DFBC64');
  grad.addColorStop(1.0, '#FFF2BE');

  ctx.fillStyle = grad;
  ctx.strokeStyle = 'rgba(28, 18, 4, 0.72)';
  ctx.lineWidth = 0.9;

  ctx.beginPath();
  ctx.moveTo(-tail, -3.2);
  ctx.lineTo(-22, -2.5);
  ctx.lineTo(0, -3.0);
  ctx.lineTo(length, -0.85);
  ctx.lineTo(length, 0.85);
  ctx.lineTo(0, 3.0);
  ctx.lineTo(-22, 2.5);
  ctx.lineTo(-tail, 3.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Classic circular counterbalance tail ring
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(-tail + 12, 0, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Inner dark hole in counterweight
  ctx.fillStyle = '#0D1015';
  ctx.beginPath();
  ctx.arc(-tail + 12, 0, 4.2, 0, Math.PI * 2);
  ctx.fill();

  // Unlit warm-cream vintage lollipop pip near tip (r = 282)
  ctx.fillStyle = '#E8C66D';
  ctx.beginPath();
  ctx.arc(pipX, 0, 7.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const pipGrad = ctx.createRadialGradient(pipX - 1.2, -1.2, 0.5, pipX, 0, 5.2);
  pipGrad.addColorStop(0.0, '#FCF7E8');
  pipGrad.addColorStop(0.65, '#EFE5C8');
  pipGrad.addColorStop(1.0, '#D4C59E');
  ctx.fillStyle = pipGrad;
  ctx.beginPath();
  ctx.arc(pipX, 0, 5.1, 0, Math.PI * 2);
  ctx.fill();

  // Polished 18k gold central seconds cap pinion
  const capGrad = ctx.createRadialGradient(-3, -3, 0.5, 0, 0, 10.5);
  capGrad.addColorStop(0, '#FFF8DC');
  capGrad.addColorStop(0.5, '#D7B257');
  capGrad.addColorStop(1, '#6C4D16');
  ctx.fillStyle = capGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 10.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(30, 20, 6, 0.65)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Tiny recessed steel center pin
  ctx.fillStyle = '#DCE3EC';
  ctx.beginPath();
  ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
  ctx.fill();

  return {
    canvas,
    shadowCanvas: bakeRectShadow(canvas, width, height, pxPerUnit, 14, 0.84),
    originX,
    originY,
    width,
    height,
    length,
    tail,
    baseHalfW: 3.2,
    tipHalfW: 0.9,
    lumeStart: pipX - 5,
    lumeEnd: pipX + 5,
    lumeHalfW: 5.1,
    pipX,
  };
}

function bakeRectShadow(
  src: HTMLCanvasElement,
  widthUnits: number,
  heightUnits: number,
  pxPerUnit: number,
  blurUnits: number,
  opacity: number,
): HTMLCanvasElement {
  const shadowScale = pxPerUnit * 0.5;
  const pxW = Math.max(8, Math.ceil(widthUnits * shadowScale));
  const pxH = Math.max(8, Math.ceil(heightUnits * shadowScale));
  const c = createOffscreenCanvas(pxW, pxH);
  const ctx = c.getContext('2d')!;
  const offPx = pxW + 120;
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.shadowColor = 'rgba(0, 0, 0, 1)';
  ctx.shadowBlur = Math.max(2, blurUnits * shadowScale);
  ctx.shadowOffsetX = offPx;
  ctx.shadowOffsetY = 0;
  ctx.drawImage(src, -offPx, 0, pxW, pxH);
  ctx.restore();
  return c;
}

function bakeSpriteShadow(
  src: HTMLCanvasElement,
  halfSize: number,
  pxPerUnit: number,
  blurUnits: number,
  opacity: number,
): HTMLCanvasElement {
  return bakeRectShadow(src, halfSize * 2, halfSize * 2, pxPerUnit, blurUnits, opacity);
}

export function buildMovementSprites(
  textures: ProceduralTextures,
  pxPerUnit: number,
): MovementSprites {
  // Composite static fluted bezel + chapter track + perlage mainplate into one base canvas
  const baseLayer = renderBezelAndTrack(textures, pxPerUnit);
  const mainplate = renderMainplate(textures, pxPerUnit);
  const baseCtx = baseLayer.getContext('2d')!;
  baseCtx.setTransform(1, 0, 0, 1, 0, 0);
  baseCtx.drawImage(mainplate, 0, 0);

  const bridgesSemiOpen = renderSkeletonBridges(textures, pxPerUnit, false);
  const bridgesFullSkeleton = renderSkeletonBridges(textures, pxPerUnit, true);
  const balanceBridge = renderBalanceBridge(textures, pxPerUnit);
  const balanceWheel = renderBalanceWheel(pxPerUnit);
  const hourHand = renderBatonHand(pxPerUnit, 268, 48, 12.8, 9.2, 30, 236, 11, 0.88);
  const minuteHand = renderBatonHand(pxPerUnit, 388, 58, 10.2, 6.2, 32, 350, 13, 0.9);
  const secondHand = renderSecondsHand(pxPerUnit);

  return {
    baseLayer,
    dateRing: renderDateRing(pxPerUnit),
    dayRing: renderDayRing(pxPerUnit),
    bridgesSemiOpen,
    bridgesSemiOpenShadow: bakeSpriteShadow(bridgesSemiOpen, FULL_HALF, pxPerUnit, 14, 0.86),
    bridgesFullSkeleton,
    bridgesFullSkeletonShadow: bakeSpriteShadow(bridgesFullSkeleton, FULL_HALF, pxPerUnit, 14, 0.86),
    apertureFrames: renderApertureFrames(pxPerUnit),
    balanceWheel,
    balanceWheelShadow: bakeSpriteShadow(balanceWheel, BALANCE_HALF, pxPerUnit, 10, 0.68),
    balanceBridge,
    hourHand,
    minuteHand,
    secondHand,
    fullHalfSize: FULL_HALF,
    balanceHalfSize: BALANCE_HALF,
  };
}
