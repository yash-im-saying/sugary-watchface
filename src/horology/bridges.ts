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

export interface MovementSprites {
  baseLayer: HTMLCanvasElement;
  dateRing: HTMLCanvasElement;
  dayRing: HTMLCanvasElement;
  bridgesSemiOpen: HTMLCanvasElement;
  bridgesFullSkeleton: HTMLCanvasElement;
  apertureFrames: HTMLCanvasElement;
  balanceWheel: HTMLCanvasElement;
  balanceWheelShadow: HTMLCanvasElement;
  balanceBridge: HTMLCanvasElement;
  hourHand: HTMLCanvasElement;
  hourHandShadow: HTMLCanvasElement;
  minuteHand: HTMLCanvasElement;
  minuteHandShadow: HTMLCanvasElement;
  secondHand: HTMLCanvasElement;
  secondHandShadow: HTMLCanvasElement;
  /** Half-width in movement units of the full movement canvases (bezel, plates, rings) */
  fullHalfSize: number;
  /** Half-width in movement units of the balance wheel sprite */
  balanceHalfSize: number;
  /** Half-width in movement units of the hand sprites */
  handHalfSize: number;
}

const FULL_HALF = MOVEMENT_RADIUS + 26; // 526 units (margin for bezel outer shadow)
const BALANCE_HALF = ESCAPEMENT.balanceRadius + 14;
const HAND_HALF = 435;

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
  width = 2.4,
): void {
  ctx.save();
  // Deep machined edge shadow
  ctx.strokeStyle = 'rgba(8, 10, 14, 0.85)';
  ctx.lineWidth = width + 1.6;
  ctx.stroke();

  // Mirror-polished 45-degree chamfer bevel (anglage)
  const bevGrad = ctx.createLinearGradient(-340, -340, 340, 340);
  bevGrad.addColorStop(0.0, '#F5F8FC');
  bevGrad.addColorStop(0.28, '#B6C0CE');
  bevGrad.addColorStop(0.55, '#596270');
  bevGrad.addColorStop(0.82, '#CFD7E2');
  bevGrad.addColorStop(1.0, '#858F9E');
  ctx.strokeStyle = bevGrad;
  ctx.lineWidth = width;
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

  // 72-flute 18k yellow gold fluted bezel
  const flutes = 72;
  const fluteStep = (Math.PI * 2) / flutes;
  const rMid = (rOut + rBezelIn) * 0.5;
  const keyLightA = -2.35; // top-left studio key light
  const fillLightA = 0.78; // warm lower-right bounce

  for (let i = 0; i < flutes; i++) {
    const a0 = i * fluteStep;
    const aPeak = a0 + fluteStep * 0.5;
    const a1 = a0 + fluteStep;

    // Two triangular prism facets per flute with surface-normal studio lighting
    const facets: [number, number, number][] = [
      [a0, aPeak, a0 + fluteStep * 0.25 - 0.58],
      [aPeak, a1, aPeak + fluteStep * 0.25 + 0.58],
    ];

    for (const [fa0, fa1, normalA] of facets) {
      const key = Math.max(0, Math.cos(normalA - keyLightA));
      const fill = Math.max(0, Math.cos(normalA - fillLightA)) * 0.48;
      const spec = Math.pow(key, 6) * 0.65 + Math.pow(fill, 4) * 0.22;
      const lum = Math.min(1, 0.14 + key * 0.62 + fill * 0.34 + spec);

      // Rich 18k yellow gold color ramp (deep bronze -> rich gold -> bright champagne)
      let r: number, g: number, b: number;
      if (lum < 0.45) {
        const t = lum / 0.45;
        r = Math.round(74 + (168 - 74) * t);
        g = Math.round(52 + (128 - 52) * t);
        b = Math.round(16 + (46 - 16) * t);
      } else if (lum < 0.82) {
        const t = (lum - 0.45) / 0.37;
        r = Math.round(168 + (238 - 168) * t);
        g = Math.round(128 + (205 - 128) * t);
        b = Math.round(46 + (116 - 46) * t);
      } else {
        const t = (lum - 0.82) / 0.18;
        r = Math.round(238 + (255 - 238) * t);
        g = Math.round(205 + (246 - 205) * t);
        b = Math.round(116 + (214 - 116) * t);
      }

      const fGrad = ctx.createRadialGradient(
        Math.cos(aPeak) * rMid * 0.15,
        Math.sin(aPeak) * rMid * 0.15,
        rBezelIn,
        0,
        0,
        rOut,
      );
      fGrad.addColorStop(0, `rgb(${Math.round(r * 0.82)}, ${Math.round(g * 0.8)}, ${Math.round(b * 0.78)})`);
      fGrad.addColorStop(0.52, `rgb(${r}, ${g}, ${b})`);
      fGrad.addColorStop(1, `rgb(${Math.min(255, Math.round(r * 1.06))}, ${Math.min(255, Math.round(g * 1.04))}, ${Math.min(255, Math.round(b * 1.0))})`);

      ctx.fillStyle = fGrad;
      ctx.beginPath();
      ctx.arc(0, 0, rOut, fa0, fa1, false);
      ctx.arc(0, 0, rBezelIn, fa1, fa0, true);
      ctx.closePath();
      ctx.fill();
    }

    // Crisp specular ridge line down each flute crest
    ctx.strokeStyle = 'rgba(255, 248, 220, 0.22)';
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    ctx.moveTo(Math.cos(aPeak) * rBezelIn, Math.sin(aPeak) * rBezelIn);
    ctx.lineTo(Math.cos(aPeak) * rOut, Math.sin(aPeak) * rOut);
    ctx.stroke();
  }

  // Polished 18k gold outer and inner bezel retaining bevels
  const rimGrad = ctx.createLinearGradient(-rOut, -rOut, rOut, rOut);
  rimGrad.addColorStop(0, '#FFF4C8');
  rimGrad.addColorStop(0.35, '#CFA64C');
  rimGrad.addColorStop(0.7, '#7D5B1A');
  rimGrad.addColorStop(1, '#F1D484');

  ctx.strokeStyle = rimGrad;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(0, 0, rOut - 1.4, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(32, 22, 6, 0.75)';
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
  // Pierced dark skeleton recesses beneath balance wheel, escape wheel, and barrel
  ctx.moveTo(ESCAPEMENT.balanceX + 86, ESCAPEMENT.balanceY);
  ctx.arc(ESCAPEMENT.balanceX, ESCAPEMENT.balanceY, 86, 0, Math.PI * 2, true);

  ctx.moveTo(GEARS.escapeWheel.x + 42, GEARS.escapeWheel.y);
  ctx.arc(GEARS.escapeWheel.x, GEARS.escapeWheel.y, 42, 0, Math.PI * 2, true);

  // Sculpted open recess under upper-right calendar train
  ctx.moveTo(188, -110);
  ctx.arc(150, -110, 38, 0, Math.PI * 2, true);

  fillWithTexture(ctx, textures.perlage, rPlate, 'evenodd');
  ctx.restore();

  // Stepped machined recesses (darkened circular wells for Barrel, Third, Balance, Escape)
  const wells: [number, number, number][] = [
    [GEARS.barrel.x, GEARS.barrel.y, 133],
    [GEARS.thirdWheel.x, GEARS.thirdWheel.y, 117],
    [0, 0, 118],
    [GEARS.cal24Wheel.x, GEARS.cal24Wheel.y, 102],
  ];
  for (const [wx, wy, wr] of wells) {
    ctx.save();
    ctx.fillStyle = 'rgba(7, 9, 13, 0.42)';
    ctx.beginPath();
    ctx.arc(wx, wy, wr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(205, 214, 226, 0.22)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  // Machined calendar shelf recess ring under the champagne Day & Date rings
  ctx.strokeStyle = 'rgba(218, 226, 238, 0.24)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, CALENDAR_GEOMETRY.dayInnerRadius - 8, 0, Math.PI * 2);
  ctx.stroke();

  // Beveled dark rims around the open balance & escape cutouts
  ctx.strokeStyle = 'rgba(225, 232, 242, 0.34)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(ESCAPEMENT.balanceX, ESCAPEMENT.balanceY, 86, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(GEARS.escapeWheel.x, GEARS.escapeWheel.y, 42, 0, Math.PI * 2);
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

  // Machined brushed steel/brass inner indexing teeth (31 teeth, open center!)
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < slots; i++) {
    const a = i * step + step * 0.5;
    const aL = a - step * 0.22;
    const aR = a + step * 0.22;
    ctx.moveTo(Math.cos(aL) * (rIn + 2), Math.sin(aL) * (rIn + 2));
    ctx.lineTo(Math.cos(a) * rTooth, Math.sin(a) * rTooth);
    ctx.lineTo(Math.cos(aR) * (rIn + 2), Math.sin(aR) * (rIn + 2));
    ctx.closePath();
  }
  const toothGrad = ctx.createLinearGradient(-rIn, -rIn, rIn, rIn);
  toothGrad.addColorStop(0, '#D4B66A');
  toothGrad.addColorStop(0.5, '#8F7538');
  toothGrad.addColorStop(1, '#C7A95E');
  ctx.fillStyle = toothGrad;
  ctx.fill();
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

  // 28 machined star-indexing teeth along inner circumference (4 per weekday)
  const teeth = 28;
  const tStep = (Math.PI * 2) / teeth;
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a = i * tStep;
    const aL = a - tStep * 0.24;
    const aR = a + tStep * 0.24;
    ctx.moveTo(Math.cos(aL) * (rIn + 1.5), Math.sin(aL) * (rIn + 1.5));
    ctx.lineTo(Math.cos(a) * rTooth, Math.sin(a) * rTooth);
    ctx.lineTo(Math.cos(aR) * (rIn + 1.5), Math.sin(aR) * (rIn + 1.5));
    ctx.closePath();
  }
  const toothGrad = ctx.createLinearGradient(-rIn, -rIn, rIn, rIn);
  toothGrad.addColorStop(0, '#E0C374');
  toothGrad.addColorStop(0.5, '#927535');
  toothGrad.addColorStop(1, '#CEAE5E');
  ctx.fillStyle = toothGrad;
  ctx.fill();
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

  const armW = fullSkeleton ? 15 : 27;

  // 1. In Semi-Open mode, render a sculpted openworked Côtes de Genève
  //    peripheral bridge ring partially framing the calendar rings with 4 wide
  //    skeleton windows (leaving 12 o'clock Day arc, 3 o'clock Date window, and
  //    broad open arcs to see the calendar rings & teeth clearly!).
  if (!fullSkeleton) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, CALENDAR_GEOMETRY.trackInnerRadius + 1, 0, Math.PI * 2);
    ctx.arc(0, 0, CALENDAR_GEOMETRY.dayInnerRadius - 2, 0, Math.PI * 2, true);

    // Cut out the 12 o'clock Day Arc aperture + 3 o'clock Date window + 4 wide skeleton viewing arcs
    const cutouts: [number, number, number, number][] = [
      // 12 o'clock Day arc cutout (exposes full weekday cleanly)
      [CALENDAR_GEOMETRY.dayInnerRadius - 1, CALENDAR_GEOMETRY.dayOuterRadius + 1, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45],
      // 3 o'clock Date window cutout
      [CALENDAR_GEOMETRY.dateInnerRadius - 1, CALENDAR_GEOMETRY.dateOuterRadius + 1, -0.14, 0.14],
      // Openworked inspection window: upper-right (1:15..2:30) showing both rings
      [CALENDAR_GEOMETRY.dayInnerRadius + 6, CALENDAR_GEOMETRY.dateOuterRadius - 6, -0.96, -0.22],
      // Openworked inspection window: lower-right (4:00..5:40) showing jumper spring & rings
      [CALENDAR_GEOMETRY.dayInnerRadius + 6, CALENDAR_GEOMETRY.dateOuterRadius - 6, 0.24, 1.38],
      // Openworked inspection window: lower-left (6:20..8:45)
      [CALENDAR_GEOMETRY.dayInnerRadius + 6, CALENDAR_GEOMETRY.dateOuterRadius - 6, 1.76, 2.94],
      // Openworked inspection window: upper-left (9:20..10:45)
      [CALENDAR_GEOMETRY.dayInnerRadius + 6, CALENDAR_GEOMETRY.dateOuterRadius - 6, -2.96, -2.14],
    ];

    for (const [r0, r1, a0, a1] of cutouts) {
      ctx.moveTo(Math.cos(a0) * r1, Math.sin(a0) * r1);
      ctx.arc(0, 0, r1, a0, a1, false);
      ctx.lineTo(Math.cos(a1) * r0, Math.sin(a1) * r0);
      ctx.arc(0, 0, r0, a1, a0, true);
      ctx.closePath();
    }

    // Fill with dark rhodium Côtes de Genève + subtle translucent tint so rings read richly
    ctx.save();
    ctx.clip('evenodd');
    ctx.drawImage(
      textures.cotesDeGeneve,
      -410,
      -410,
      820,
      820,
    );
    // Deep architectural dark-steel tonal balance so gold hands & champagne rings pop
    ctx.fillStyle = 'rgba(14, 17, 23, 0.44)';
    ctx.fillRect(-410, -410, 820, 820);
    ctx.restore();

    strokeAnglageBevel(ctx, 2.0);
    ctx.restore();
  }

  // 2. Sculpted Skeletonized Going-Train & Barrel Bridges (Côtes de Genève + Anglage)
  const buildBridgeRibsPath = () => {
    ctx.beginPath();

    // A) Barrel & Upper-Left Arch Bridge (anchors at peripheral ring -> Barrel arbor -> Center arbor)
    const bx = GEARS.barrel.x;
    const by = GEARS.barrel.y;
    const tx = GEARS.thirdWheel.x;
    const ty = GEARS.thirdWheel.y;
    const ex = GEARS.escapeWheel.x;
    const ey = GEARS.escapeWheel.y;
    const px = ESCAPEMENT.palletX;
    const py = ESCAPEMENT.palletY;
    const mx = GEARS.minuteWheel.x;
    const my = GEARS.minuteWheel.y;
    const cx24 = GEARS.cal24Wheel.x;
    const cy24 = GEARS.cal24Wheel.y;

    // Helper for sculpted tapered bridge strut between two points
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

    // Sculpted ribs connecting every real watch arbor to the outer chassis ring!
    // 1. Barrel anchor strut (10:30 edge -> Barrel hub -> Center)
    addStrut(-218, -212, bx, by, armW * 0.85, armW * 0.9, -12);
    addStrut(bx, by, 0, 0, armW * 0.72, armW * 0.85, 14);
    addBoss(bx, by, fullSkeleton ? 17 : 24);

    // 2. Third wheel bridge arm (8:00 edge -> Third arbor -> Center)
    addStrut(-254, 152, tx, ty, armW * 0.82, armW * 0.78, 10);
    addStrut(tx, ty, 0, 0, armW * 0.68, armW * 0.78, -12);
    addBoss(tx, ty, fullSkeleton ? 16 : 22);

    // 3. Escape & Pallet cock (4:15 edge -> Escape arbor -> Pallet arbor)
    addStrut(214, 198, ex, ey, armW * 0.78, armW * 0.72, -10);
    addStrut(ex, ey, px, py, armW * 0.55, armW * 0.52, 6);
    addBoss(ex, ey, fullSkeleton ? 13 : 18);
    addBoss(px, py, fullSkeleton ? 10 : 13);

    // 4. Motion works & 24h calendar bridge arm
    if (!fullSkeleton) {
      // Semi-Open shows a sweeping arched bridge supporting Minute & Cal24 arbors
      addStrut(0, 0, mx, my, armW * 0.65, armW * 0.62, -6);
      addStrut(mx, my, -38, -280, armW * 0.62, armW * 0.75, 10);
      addStrut(0, 0, cx24, cy24, armW * 0.62, armW * 0.65, 12);
      addStrut(cx24, cy24, 266, -110, armW * 0.65, armW * 0.78, -10);
      addBoss(mx, my, 15);
      addBoss(cx24, cy24, 18);
    } else {
      // Full Skeleton uses razor-slender arched bridge struts so Motion Works & Cal24 are 95% exposed!
      addStrut(mx, my, -36, -286, 8.5, 11, 8);
      addStrut(cx24, cy24, 268, -108, 9.5, 12, -8);
      addBoss(mx, my, 11);
      addBoss(cx24, cy24, 13);
    }

    // Center arbor sculpted bridge boss
    addBoss(0, 0, fullSkeleton ? 21 : 28);
  };

  // Cast shadow beneath bridges
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetX = 4;
  ctx.shadowOffsetY = 6;
  buildBridgeRibsPath();
  ctx.fillStyle = '#252A32';
  ctx.fill();
  ctx.restore();

  // Fill bridges with authentic Côtes de Genève brushed 904L steel
  ctx.save();
  buildBridgeRibsPath();
  fillWithTexture(ctx, textures.cotesDeGeneve, 420);
  ctx.restore();

  // Mirror-beveled chamfered anglage edges along every rib
  ctx.save();
  buildBridgeRibsPath();
  strokeAnglageBevel(ctx, fullSkeleton ? 1.8 : 2.3);
  ctx.restore();

  // 3. Synthetic crimson ruby bearings set in 18k gold chatons at every arbor
  drawRubyChaton(ctx, GEARS.thirdWheel.x, GEARS.thirdWheel.y, 7.6, true);
  drawRubyChaton(ctx, GEARS.escapeWheel.x, GEARS.escapeWheel.y, 6.2, true);
  drawRubyChaton(ctx, ESCAPEMENT.palletX, ESCAPEMENT.palletY, 4.6, true);
  drawRubyChaton(ctx, GEARS.minuteWheel.x, GEARS.minuteWheel.y, 5.5, true);
  drawRubyChaton(ctx, GEARS.cal24Wheel.x, GEARS.cal24Wheel.y, 6.8, true);
  drawRubyChaton(ctx, 0, 0, 10.5, false);

  // 4. Mirror-polished bevel-slotted 904L steel bridge screws
  const screws: [number, number, number, number][] = [
    [-204, -198, 7.5, 0.42],
    [-236, 140, 7.2, 1.15],
    [198, 184, 6.8, -0.55],
    [-34, -264, 6.2, 0.88],
    [248, -102, 6.8, -0.25],
    [GEARS.barrel.x - 16, GEARS.barrel.y - 16, 5.2, 0.65],
  ];
  for (const [sx, sy, sr, sa] of screws) {
    drawSlottedScrew(ctx, sx, sy, sr, sa);
  }

  return canvas;
}

/**
 * 5. Sculpted horizontal Caliber 3255 Balance Bridge across 6 o'clock (y = 172),
 *    rendered above the oscillating balance wheel & blue Parachrom hairspring!
 */
function renderBalanceBridge(
  textures: ProceduralTextures,
  pxPerUnit: number,
): HTMLCanvasElement {
  const pixelSize = Math.ceil(FULL_HALF * 2 * pxPerUnit);
  const canvas = createOffscreenCanvas(pixelSize, pixelSize);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(pxPerUnit, pxPerUnit);
  ctx.translate(FULL_HALF, FULL_HALF);

  const bx = ESCAPEMENT.balanceX; // 0
  const by = ESCAPEMENT.balanceY; // 172

  const traceBridge = () => {
    ctx.beginPath();
    // Classic Rolex double-anchored horizontal traverse balance bridge
    ctx.moveTo(bx - 134, by - 14);
    ctx.quadraticCurveTo(bx - 70, by - 9, bx - 22, by - 15);
    ctx.arc(bx, by, 23, -Math.PI * 0.78, -Math.PI * 0.22, false);
    ctx.quadraticCurveTo(bx + 70, by - 9, bx + 134, by - 14);
    ctx.quadraticCurveTo(bx + 144, by, bx + 134, by + 14);
    ctx.quadraticCurveTo(bx + 70, by + 9, bx + 22, by + 15);
    ctx.arc(bx, by, 23, Math.PI * 0.22, Math.PI * 0.78, false);
    ctx.quadraticCurveTo(bx - 70, by + 9, bx - 134, by + 14);
    ctx.quadraticCurveTo(bx - 144, by, bx - 134, by - 14);
    ctx.closePath();
  };

  // Shadow onto balance wheel & hairspring
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
  ctx.shadowBlur = 11;
  ctx.shadowOffsetX = 3;
  ctx.shadowOffsetY = 5;
  traceBridge();
  ctx.fillStyle = '#242932';
  ctx.fill();
  ctx.restore();

  // Fill with Côtes de Genève brushed steel
  ctx.save();
  traceBridge();
  fillWithTexture(ctx, textures.cotesDeGeneve, 420);
  ctx.restore();

  // Mirror-polished anglage bevel
  ctx.save();
  traceBridge();
  strokeAnglageBevel(ctx, 2.0);
  ctx.restore();

  // Gold hairspring stud holder arm extending slightly upward-left
  ctx.save();
  const studGrad = ctx.createLinearGradient(bx - 40, by - 25, bx - 12, by - 5);
  studGrad.addColorStop(0, '#FFF1BE');
  studGrad.addColorStop(0.5, '#CFA64C');
  studGrad.addColorStop(1, '#7D5B1C');
  ctx.fillStyle = studGrad;
  ctx.beginPath();
  ctx.roundRect(bx - 46, by - 24, 15, 9, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(30, 20, 6, 0.7)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.restore();

  // Twin height-adjustment screws on left & right feet (signature Rolex traverse bridge!)
  drawSlottedScrew(ctx, bx - 118, by, 7.2, 0.35);
  drawSlottedScrew(ctx, bx + 118, by, 7.2, -0.45);

  // Gold Microstella-style Paraflex shock absorber spring + central crimson ruby jewel
  ctx.save();
  ctx.strokeStyle = '#E6C36B';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(bx, by, 16, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  drawRubyChaton(ctx, bx, by, 9.5, true);

  return canvas;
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

  // C) Applied faceted 18k yellow gold baton hour indices with Chromalight inlays
  //    (rendered on this foreground layer so they float crisply above bridges & rings)
  const rRehautIn = 429;
  for (let h = 0; h < 12; h++) {
    const a = -Math.PI / 2 + (h / 12) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);

    if (h === 0) {
      ctx.save();
      ctx.translate(416.5, 0);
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
      ctx.restore();
    } else if (h === 3) {
      ctx.fillStyle = '#E5C56F';
      ctx.fillRect(410, -2.5, 13, 5);
      ctx.strokeStyle = 'rgba(40, 26, 6, 0.7)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(410, -2.5, 13, 5);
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

      const lumePad = 3.2;
      const lumeHalfW = halfW * 0.48;
      const lumeGrad = ctx.createLinearGradient(
        xStart + lumePad,
        -lumeHalfW,
        xStart + lumePad,
        lumeHalfW,
      );
      lumeGrad.addColorStop(0, '#F3FCFF');
      lumeGrad.addColorStop(0.5, '#D7F1F9');
      lumeGrad.addColorStop(1, '#A9D6E8');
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
 * 8. Faceted 18k yellow gold Baton Hands (Hour, Minute, slender Seconds)
 *    with icy Chromalight luminous center inlays, drawn along +X (angle = 0).
 */
function renderBatonHand(
  pxPerUnit: number,
  length: number,
  tail: number,
  baseHalfW: number,
  tipHalfW: number,
  lumeStart: number,
  lumeEnd: number,
): HTMLCanvasElement {
  const pixelSize = Math.ceil(HAND_HALF * 2 * pxPerUnit);
  const canvas = createOffscreenCanvas(pixelSize, pixelSize);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(pxPerUnit, pxPerUnit);
  ctx.translate(HAND_HALF, HAND_HALF);

  // Crisp dark micro-edge outline so gold hands maintain razor-sharp legibility over skeleton gears
  ctx.fillStyle = 'rgba(18, 12, 4, 0.85)';
  ctx.beginPath();
  ctx.moveTo(-tail - 1.5, -baseHalfW * 0.72 - 1);
  ctx.lineTo(length - 10, -tipHalfW - 1);
  ctx.lineTo(length + 1.5, 0);
  ctx.lineTo(length - 10, tipHalfW + 1);
  ctx.lineTo(-tail - 1.5, baseHalfW * 0.72 + 1);
  ctx.closePath();
  ctx.fill();

  // Upper sunlit facet of polished 18k yellow gold hand
  const upperGrad = ctx.createLinearGradient(-tail, -baseHalfW, length, 0);
  upperGrad.addColorStop(0.0, '#F7E7B0');
  upperGrad.addColorStop(0.35, '#FFF6D4');
  upperGrad.addColorStop(0.75, '#E4C26B');
  upperGrad.addColorStop(1.0, '#FFF1BE');
  ctx.fillStyle = upperGrad;
  ctx.beginPath();
  ctx.moveTo(-tail, -baseHalfW * 0.72);
  ctx.lineTo(0, -baseHalfW);
  ctx.lineTo(length - 11, -tipHalfW);
  ctx.lineTo(length, 0);
  ctx.lineTo(-tail, 0);
  ctx.closePath();
  ctx.fill();

  // Lower shaded facet (classic Rolex faceted baton depth!)
  const lowerGrad = ctx.createLinearGradient(-tail, 0, length, baseHalfW);
  lowerGrad.addColorStop(0.0, '#A67E2C');
  lowerGrad.addColorStop(0.45, '#C9A148');
  lowerGrad.addColorStop(0.85, '#7E5B1A');
  lowerGrad.addColorStop(1.0, '#B9923B');
  ctx.fillStyle = lowerGrad;
  ctx.beginPath();
  ctx.moveTo(-tail, 0);
  ctx.lineTo(length, 0);
  ctx.lineTo(length - 11, tipHalfW);
  ctx.lineTo(0, baseHalfW);
  ctx.lineTo(-tail, baseHalfW * 0.72);
  ctx.closePath();
  ctx.fill();

  // Subtle icy-blue Chromalight luminous center inlay
  const lumeW = baseHalfW * 0.44;
  ctx.save();
  ctx.shadowColor = 'rgba(130, 224, 255, 0.35)';
  ctx.shadowBlur = 5;
  const lumeGrad = ctx.createLinearGradient(lumeStart, -lumeW, lumeStart, lumeW);
  lumeGrad.addColorStop(0, '#F5FDFF');
  lumeGrad.addColorStop(0.5, '#DDF4FC');
  lumeGrad.addColorStop(1, '#ABD7EA');
  ctx.fillStyle = lumeGrad;
  ctx.beginPath();
  ctx.roundRect(lumeStart, -lumeW, lumeEnd - lumeStart, lumeW * 2, lumeW * 0.7);
  ctx.fill();
  ctx.restore();

  // Center gold boss collar
  const hubR = baseHalfW * 1.45;
  const hubGrad = ctx.createRadialGradient(-hubR * 0.3, -hubR * 0.3, 1, 0, 0, hubR);
  hubGrad.addColorStop(0, '#FFF5CC');
  hubGrad.addColorStop(0.55, '#CFA64C');
  hubGrad.addColorStop(1, '#6C4C15');
  ctx.fillStyle = hubGrad;
  ctx.beginPath();
  ctx.arc(0, 0, hubR, 0, Math.PI * 2);
  ctx.fill();

  return canvas;
}

/**
 * Slender polished 18k gold baton/lollipop Center Seconds Hand.
 */
function renderSecondsHand(pxPerUnit: number): HTMLCanvasElement {
  const pixelSize = Math.ceil(HAND_HALF * 2 * pxPerUnit);
  const canvas = createOffscreenCanvas(pixelSize, pixelSize);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(pxPerUnit, pxPerUnit);
  ctx.translate(HAND_HALF, HAND_HALF);

  const length = 414;
  const tail = 104;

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

  // Subtle luminous lollipop pip near tip (r = 282)
  const pipX = 282;
  ctx.fillStyle = '#E8C66D';
  ctx.beginPath();
  ctx.arc(pipX, 0, 7.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.save();
  ctx.shadowColor = 'rgba(130, 224, 255, 0.45)';
  ctx.shadowBlur = 5;
  ctx.fillStyle = '#E4F7FC';
  ctx.beginPath();
  ctx.arc(pipX, 0, 4.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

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

  return canvas;
}

function bakeSpriteShadow(
  src: HTMLCanvasElement,
  halfSize: number,
  pxPerUnit: number,
  blurUnits: number,
  opacity: number,
): HTMLCanvasElement {
  const shadowScale = pxPerUnit * 0.5;
  const pxSize = Math.max(8, Math.ceil(halfSize * 2 * shadowScale));
  const c = createOffscreenCanvas(pxSize, pxSize);
  const ctx = c.getContext('2d')!;
  const offPx = pxSize + 120;
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.shadowColor = 'rgba(0, 0, 0, 1)';
  ctx.shadowBlur = Math.max(2, blurUnits * shadowScale);
  ctx.shadowOffsetX = offPx;
  ctx.shadowOffsetY = 0;
  ctx.drawImage(src, -offPx, 0, pxSize, pxSize);
  ctx.restore();
  return c;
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

  const balanceWheel = renderBalanceWheel(pxPerUnit);
  const hourHand = renderBatonHand(pxPerUnit, 266, 48, 12.2, 8.8, 32, 232);
  const minuteHand = renderBatonHand(pxPerUnit, 386, 58, 9.6, 5.8, 34, 346);
  const secondHand = renderSecondsHand(pxPerUnit);

  return {
    baseLayer,
    dateRing: renderDateRing(pxPerUnit),
    dayRing: renderDayRing(pxPerUnit),
    bridgesSemiOpen: renderSkeletonBridges(textures, pxPerUnit, false),
    bridgesFullSkeleton: renderSkeletonBridges(textures, pxPerUnit, true),
    apertureFrames: renderApertureFrames(pxPerUnit),
    balanceWheel,
    balanceWheelShadow: bakeSpriteShadow(balanceWheel, BALANCE_HALF, pxPerUnit, 9, 0.62),
    balanceBridge: renderBalanceBridge(textures, pxPerUnit),
    hourHand,
    hourHandShadow: bakeSpriteShadow(hourHand, HAND_HALF, pxPerUnit, 10, 0.68),
    minuteHand,
    minuteHandShadow: bakeSpriteShadow(minuteHand, HAND_HALF, pxPerUnit, 12, 0.7),
    secondHand,
    secondHandShadow: bakeSpriteShadow(secondHand, HAND_HALF, pxPerUnit, 13, 0.66),
    fullHalfSize: FULL_HALF,
    balanceHalfSize: BALANCE_HALF,
    handHalfSize: HAND_HALF,
  };
}
