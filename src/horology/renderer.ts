/**
 * High-DPI 60fps Canvas Compositor for the Caliber 3255 Skeleton Live Wallpaper.
 *
 * Pre-renders static procedural metal textures, involute gears, bridges, and
 * calendar rings onto offscreen canvases at startup so the animation loop only
 * composites cached sprites, real-time breathing hairspring, Swiss lever pallet
 * fork, jumper springs, Cyclops lens magnification, and subtle light sheen.
 */

import {
  MOVEMENT_RADIUS,
  GEARS,
  ESCAPEMENT,
  CALENDAR_GEOMETRY,
  GearId,
  MovementState,
  computeMovementState,
} from './kinematics';
import { createOffscreenCanvas, createProceduralTextures, drawSlottedScrew } from './textures';
import { GearSpriteCache, buildGearSpriteCache } from './gears';
import { MovementSprites, buildMovementSprites } from './bridges';

export type CutawayMode = 'semi-open' | 'full-skeleton';

export interface EngineCallbacks {
  onCutawayChange?: (mode: CutawayMode) => void;
}

export class Caliber3255Engine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private rafId: number | null = null;
  private timeoutId: number | null = null;
  private destroyed = false;

  private width = 0;
  private height = 0;
  private dpr = 1;
  private scale = 1;
  private cx = 0;
  private cy = 0;
  private spritePxPerUnit = 1;

  private backdropCanvas: HTMLCanvasElement | null = null;
  private gearSprites: GearSpriteCache | null = null;
  private movementSprites: MovementSprites | null = null;

  private cutawayMode: CutawayMode = 'semi-open';
  private cutawayBlend = 0; // 0 = semi-open, 1 = full-skeleton

  // Mouse-responsive studio light angle (falls back to slow ambient drift when idle)
  private lightAngle = -2.35;
  private targetLightAngle = -2.35;
  private lightElevation = 0.32;
  private targetLightElevation = 0.32;
  private lastPointerMoveMs = 0;

  // Optional hidden time offset (?time=ISO) for deterministic inspection; 0 in normal operation
  private timeOffsetMs = 0;
  private lastFrameMs = 0;
  private callbacks: EngineCallbacks;

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks = {}) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = ctx;
    this.callbacks = callbacks;

    // Parse optional hidden ?time=ISO parameter for testing midnight snap
    if (typeof window !== 'undefined' && window.location && window.location.search) {
      const params = new URLSearchParams(window.location.search);
      const timeParam = params.get('time');
      if (timeParam) {
        const parsed = Date.parse(timeParam);
        if (!Number.isNaN(parsed)) {
          this.timeOffsetMs = parsed - Date.now();
        }
      }
      const modeParam = params.get('mode');
      if (modeParam === 'full-skeleton') {
        this.cutawayMode = 'full-skeleton';
        this.cutawayBlend = 1;
      }
    }

    this.handleResize = this.handleResize.bind(this);
    this.handlePointerMove = this.handlePointerMove.bind(this);
    this.tick = this.tick.bind(this);

    this.resize(true);
    window.addEventListener('resize', this.handleResize, { passive: true });
    window.addEventListener('pointermove', this.handlePointerMove, { passive: true });
  }

  public start(): void {
    if (this.rafId !== null || this.destroyed) return;
    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.timeoutId !== null) {
      clearTimeout(this.timeoutId);
      this.timeoutId = null;
    }
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('pointermove', this.handlePointerMove);
  }

  public getCutawayMode(): CutawayMode {
    return this.cutawayMode;
  }

  public setCutawayMode(mode: CutawayMode): void {
    this.cutawayMode = mode;
    this.callbacks.onCutawayChange?.(mode);
  }

  public toggleCutaway(): CutawayMode {
    const next: CutawayMode =
      this.cutawayMode === 'semi-open' ? 'full-skeleton' : 'semi-open';
    this.setCutawayMode(next);
    return next;
  }

  private handleResize(): void {
    this.resize(false);
  }

  private handlePointerMove(e: PointerEvent): void {
    if (this.width <= 0 || this.height <= 0) return;
    const nx = (e.clientX - this.cx) / (this.width * 0.5);
    const ny = (e.clientY - this.cy) / (this.height * 0.5);
    // Gentle studio light shift biased toward top-left key light
    this.targetLightAngle = Math.atan2(ny - 0.35, nx - 0.35);
    this.targetLightElevation = Math.min(0.85, Math.max(0.15, Math.hypot(nx, ny) * 0.65));
    this.lastPointerMoveMs = performance.now();
  }

  private resize(forceRebuild: boolean): void {
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(320, Math.round(rect.width || window.innerWidth));
    const cssH = Math.max(240, Math.round(rect.height || window.innerHeight));
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);

    this.width = cssW;
    this.height = cssH;
    this.dpr = dpr;
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);

    this.cx = cssW * 0.5;
    this.cy = cssH * 0.5;

    // Generous dark obsidian margin so desktop icons remain crisp and readable at 2560x1440
    const targetDiameter = Math.min(cssH * 0.76, cssW * 0.66);
    this.scale = targetDiameter / (MOVEMENT_RADIUS * 2);

    this.buildBackdrop();

    // Rebuild cached offscreen movement sprites only when pixel density changes materially
    const desiredPxPerUnit = Math.max(0.85, Math.min(2.4, this.scale * dpr));
    if (
      forceRebuild ||
      !this.gearSprites ||
      !this.movementSprites ||
      Math.abs(desiredPxPerUnit - this.spritePxPerUnit) / this.spritePxPerUnit > 0.18
    ) {
      this.spritePxPerUnit = desiredPxPerUnit;
      const texSize = desiredPxPerUnit > 1.35 ? 768 : 512;
      const textures = createProceduralTextures(texSize);
      this.gearSprites = buildGearSpriteCache(desiredPxPerUnit);
      this.movementSprites = buildMovementSprites(textures, desiredPxPerUnit);
    }
  }

  /**
   * Deep obsidian matte-vignette background (#08090B to #121418).
   */
  private buildBackdrop(): void {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const bg = createOffscreenCanvas(w, h);
    const ctx = bg.getContext('2d')!;

    const rMax = Math.hypot(w, h) * 0.56;
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.48, rMax * 0.04, w * 0.5, h * 0.5, rMax);
    grad.addColorStop(0.0, '#121418');
    grad.addColorStop(0.38, '#0D0F13');
    grad.addColorStop(0.75, '#090A0D');
    grad.addColorStop(1.0, '#08090B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Extremely subtle matte micro-grain vignette so 1440p dark gradients never band
    const img = ctx.getImageData(0, 0, w, h);
    const data = img.data;
    let seed = 133742;
    for (let i = 0; i < data.length; i += 4) {
      seed = (seed * 1664525 + 1013904223) | 0;
      const n = ((seed >>> 24) & 3) - 1; // -1..+2 micro-dither
      data[i] = Math.max(0, Math.min(255, data[i] + n));
      data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n));
      data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n));
    }
    ctx.putImageData(img, 0, 0);
    this.backdropCanvas = bg;
  }

  private tick(nowMs: number): void {
    if (this.destroyed) return;
    const frameStart = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    // Smoothly transition bridge cutaway state
    const targetBlend = this.cutawayMode === 'full-skeleton' ? 1 : 0;
    const blendStep = 1 - Math.exp(-dt * 14);
    this.cutawayBlend += (targetBlend - this.cutawayBlend) * blendStep;
    if (Math.abs(targetBlend - this.cutawayBlend) < 0.004) {
      this.cutawayBlend = targetBlend;
    }

    // Slow ambient studio light drift when mouse is idle (> 3.2s)
    if (nowMs - this.lastPointerMoveMs > 3200) {
      const ambientPhase = nowMs * 0.00022;
      this.targetLightAngle = -2.35 + Math.sin(ambientPhase) * 0.42;
      this.targetLightElevation = 0.34 + Math.cos(ambientPhase * 0.7) * 0.1;
    }

    // Smooth angular interpolation for studio light sheen
    let dA = this.targetLightAngle - this.lightAngle;
    while (dA > Math.PI) dA -= Math.PI * 2;
    while (dA < -Math.PI) dA += Math.PI * 2;
    const lightLerp = 1 - Math.exp(-dt * 3.5);
    this.lightAngle += dA * lightLerp;
    this.lightElevation += (this.targetLightElevation - this.lightElevation) * lightLerp;

    const currentDate = new Date(Date.now() + this.timeOffsetMs);
    const state = computeMovementState(currentDate);
    this.renderFrame(state);

    const frameCost = performance.now() - frameStart;
    if (frameCost > 14) {
      // Software-rasterized fallback: yield briefly so browser input & compositor stay responsive
      this.rafId = null;
      this.timeoutId = window.setTimeout(() => {
        this.timeoutId = null;
        if (!this.destroyed) {
          this.rafId = requestAnimationFrame(this.tick);
        }
      }, 16);
    } else {
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  private renderFrame(state: MovementState): void {
    const ctx = this.ctx;
    const gears = this.gearSprites;
    const sprites = this.movementSprites;
    if (!gears || !sprites) return;

    // 1. Matte obsidian vignette backdrop (native pixel copy)
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.backdropCanvas) {
      ctx.drawImage(this.backdropCanvas, 0, 0);
    } else {
      ctx.fillStyle = '#08090B';
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }

    // Enter normalized movement coordinate system (centered at (0,0), outer bezel radius = 500)
    const totalScale = this.scale * this.dpr;
    ctx.setTransform(totalScale, 0, 0, totalScale, this.cx * this.dpr, this.cy * this.dpr);

    const fullSize = sprites.fullHalfSize * 2;
    const fullOff = -sprites.fullHalfSize;

    // 2. Combined static 72-flute 18k Gold Bezel, Steel Rehaut, Track & Perlage Mainplate
    ctx.drawImage(sprites.baseLayer, fullOff, fullOff, fullSize, fullSize);

    // Directional shadow offset subtle tie-in with studio light
    const shX = -Math.cos(this.lightAngle) * 4.2;
    const shY = -Math.sin(this.lightAngle) * 4.2;

    // 4. Lower Going Train (Mainspring Barrel, Center Pinion & Wheel, Third Pinion)
    this.drawGear(ctx, 'barrel', state.angles.barrel, shX * 0.9, shY * 0.9);
    this.drawGear(ctx, 'centerPinion', state.angles.centerPinion, shX * 0.6, shY * 0.6);
    this.drawGear(ctx, 'centerWheel', state.angles.centerWheel, shX * 0.9, shY * 0.9);
    this.drawGear(ctx, 'thirdPinion', state.angles.thirdPinion, shX * 0.6, shY * 0.6);

    // 5. Upper Going Train & Escapement
    this.drawGear(ctx, 'thirdWheel', state.angles.thirdWheel, shX * 0.95, shY * 0.95);
    this.drawGear(ctx, 'fourthPinion', state.angles.fourthPinion, shX * 0.6, shY * 0.6);
    this.drawGear(ctx, 'fourthWheel', state.angles.fourthWheel, shX * 1.0, shY * 1.0);
    this.drawGear(ctx, 'escapePinion', state.angles.escapePinion, shX * 0.6, shY * 0.6);
    this.drawGear(ctx, 'escapeWheel', state.angles.escapeWheel, shX * 0.9, shY * 0.9);

    // Animated Swiss Lever Pallet Fork with dual ruby pallet stones
    this.drawPalletFork(ctx, state, shX * 0.8, shY * 0.8);

    // Free-sprung 18k gold Balance Wheel & real-time breathing metallic blue Parachrom hairspring
    this.drawBalanceAndHairspring(ctx, state, shX * 1.1, shY * 1.1);

    // 6. Motion Works (12:1 Reduction) & 24-Hour Calendar Drive
    this.drawGear(ctx, 'cannonPinion', state.angles.cannonPinion, shX * 0.5, shY * 0.5);
    this.drawGear(ctx, 'minuteWheel', state.angles.minuteWheel, shX * 0.8, shY * 0.8);
    this.drawGear(ctx, 'minutePinion', state.angles.minutePinion, shX * 0.5, shY * 0.5);
    this.drawGear(ctx, 'hourWheel', state.angles.hourWheel, shX * 0.85, shY * 0.85);
    this.drawGear(ctx, 'cal24Wheel', state.angles.cal24Wheel, shX * 0.85, shY * 0.85);

    // Visible spring-loaded calendar driving finger on the 24-hour wheel
    this.drawCalendarDrivingFinger(ctx, state);

    // 7. Exposed Concentric Rotary Day & Date Rings + Ruby-Tipped Jumper Springs
    // Soft ambient shadow ring beneath the champagne calendar rings (zero runtime blur)
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(shX * 0.6, shY * 0.6, CALENDAR_GEOMETRY.dayInnerRadius - 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Outer 31-day Date ring
    ctx.save();
    ctx.rotate(state.calendar.dateRingAngle);
    ctx.drawImage(sprites.dateRing, fullOff, fullOff, fullSize, fullSize);
    ctx.restore();

    // Inner 7-day Weekday ring
    ctx.save();
    ctx.rotate(state.calendar.dayRingAngle);
    ctx.drawImage(sprites.dayRing, fullOff, fullOff, fullSize, fullSize);
    ctx.restore();

    // Animated Ruby-Tipped Jumper Springs engaging Date & Day indexing teeth
    this.drawJumperSprings(ctx, state.calendar.jumperDeflection);

    // 8. Skeletonized Côtes de Genève Bridges (smooth Semi-Open <-> Full Skeleton cutaway blend)
    if (this.cutawayBlend < 0.999) {
      ctx.save();
      ctx.globalAlpha = 1 - this.cutawayBlend;
      ctx.drawImage(sprites.bridgesSemiOpen, fullOff, fullOff, fullSize, fullSize);
      ctx.restore();
    }
    if (this.cutawayBlend > 0.001) {
      ctx.save();
      ctx.globalAlpha = this.cutawayBlend;
      ctx.drawImage(sprites.bridgesFullSkeleton, fullOff, fullOff, fullSize, fullSize);
      ctx.restore();
    }

    // Sculpted horizontal Caliber 3255 traverse Balance Bridge across 6 o'clock
    ctx.drawImage(sprites.balanceBridge, fullOff, fullOff, fullSize, fullSize);

    // Gold-framed 12 o'clock Day Arc & 3 o'clock Date Reading Apertures
    ctx.drawImage(sprites.apertureFrames, fullOff, fullOff, fullSize, fullSize);

    // 9. Subtle Realistic Glass Cyclops Lens Magnification Distortion at 3 o'clock Date Aperture
    this.drawCyclopsMagnifier(ctx, state, sprites);

    // 10. Polished 18k Yellow Gold Baton Hands (Hour, Minute, Center Seconds) + pre-baked soft shadows
    const handSize = sprites.handHalfSize * 2;
    const handOff = -sprites.handHalfSize;

    this.drawHand(ctx, sprites.hourHand, sprites.hourHandShadow, state.hands.hour, handOff, handSize, shX * 1.8, shY * 1.8);
    this.drawHand(ctx, sprites.minuteHand, sprites.minuteHandShadow, state.hands.minute, handOff, handSize, shX * 2.3, shY * 2.3);
    this.drawHand(ctx, sprites.secondHand, sprites.secondHandShadow, state.hands.second, handOff, handSize, shX * 2.8, shY * 2.8);

    // 11. Subtle Dynamic Metallic Light-Sheen & Sapphire Crystal Dome Reflection
    this.drawDynamicLightSheen(ctx);
  }

  private drawGear(
    ctx: CanvasRenderingContext2D,
    id: GearId,
    angle: number,
    shX: number,
    shY: number,
  ): void {
    const spec = GEARS[id];
    const sprite = this.gearSprites![id];
    const size = sprite.halfSize * 2;
    const shSize = sprite.shadowHalfSize * 2;

    // Pre-baked soft directional drop shadow (0 runtime blur cost)
    ctx.save();
    ctx.translate(spec.x + shX, spec.y + shY);
    ctx.rotate(angle);
    ctx.drawImage(
      sprite.shadowCanvas,
      -sprite.shadowHalfSize,
      -sprite.shadowHalfSize,
      shSize,
      shSize,
    );
    ctx.restore();

    // Crisp cached involute gear sprite
    ctx.save();
    ctx.translate(spec.x, spec.y);
    ctx.rotate(angle);
    ctx.drawImage(sprite.canvas, -sprite.halfSize, -sprite.halfSize, size, size);
    ctx.restore();
  }

  private drawHand(
    ctx: CanvasRenderingContext2D,
    sprite: HTMLCanvasElement,
    shadowSprite: HTMLCanvasElement,
    angle: number,
    offset: number,
    size: number,
    shX: number,
    shY: number,
  ): void {
    ctx.save();
    ctx.translate(shX, shY);
    ctx.rotate(angle);
    ctx.drawImage(shadowSprite, offset, offset, size, size);
    ctx.restore();

    ctx.save();
    ctx.rotate(angle);
    ctx.drawImage(sprite, offset, offset, size, size);
    ctx.restore();
  }

  /**
   * Animated Swiss lever pallet fork with twin crimson ruby pallet stones
   * locking and releasing the 20-tooth club-tooth escape wheel 8 times/sec.
   */
  private drawPalletFork(
    ctx: CanvasRenderingContext2D,
    state: MovementState,
    shX: number,
    shY: number,
  ): void {
    const px = ESCAPEMENT.palletX;
    const py = ESCAPEMENT.palletY;
    const ex = ESCAPEMENT.escapeX;
    const ey = ESCAPEMENT.escapeY;
    const bx = ESCAPEMENT.balanceX;
    const by = ESCAPEMENT.balanceY;

    const toEscAngle = Math.atan2(ey - py, ex - px);
    const toBalAngle = Math.atan2(by - py, bx - px);
    const distToBal = Math.hypot(bx - px, by - py);
    const leverLen = distToBal - 15.5;

    // Crisp offset drop shadow pass (zero runtime blur)
    ctx.save();
    ctx.translate(px + shX, py + shY);
    ctx.rotate(state.escapement.palletAngle);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.lineCap = 'round';
    ctx.save();
    ctx.rotate(toBalAngle);
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(leverLen, 0);
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.rotate(toEscAngle);
    ctx.lineWidth = 6.0;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(10, -24, 31, -30);
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(14, 24, 34, 26);
    ctx.stroke();
    ctx.restore();
    ctx.restore();

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(state.escapement.palletAngle);

    // 1. Lever stem extending from pallet pivot toward balance wheel roller jewel
    ctx.save();
    ctx.rotate(toBalAngle);
    const steelGrad = ctx.createLinearGradient(0, -4, leverLen, 4);
    steelGrad.addColorStop(0, '#E8EEF5');
    steelGrad.addColorStop(0.5, '#99A3B2');
    steelGrad.addColorStop(1, '#58606E');
    ctx.fillStyle = steelGrad;
    ctx.strokeStyle = 'rgba(15, 18, 24, 0.75)';
    ctx.lineWidth = 0.8;

    ctx.beginPath();
    ctx.moveTo(0, -3.2);
    ctx.lineTo(leverLen - 8, -2.0);
    ctx.lineTo(leverLen + 2, -6.2);
    ctx.lineTo(leverLen + 4, -4.4);
    ctx.lineTo(leverLen - 2, -1.8);
    ctx.lineTo(leverLen - 2, 1.8);
    ctx.lineTo(leverLen + 4, 4.4);
    ctx.lineTo(leverLen + 2, 6.2);
    ctx.lineTo(leverLen - 8, 2.0);
    ctx.lineTo(0, 3.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 2. Anchor arms straddling the 20-tooth Escape Wheel rim (entry & exit arms)
    ctx.save();
    ctx.rotate(toEscAngle);

    ctx.strokeStyle = '#CFD7E2';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(10, -24, 29, -31);
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(14, 24, 33, 27);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(24, 28, 36, 0.55)';
    ctx.lineWidth = 1.0;
    ctx.stroke();

    // Entry & Exit Translucent Synthetic Crimson Ruby Pallet Stones
    const drawStone = (sx: number, sy: number, rot: number) => {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(rot);
      const rGrad = ctx.createLinearGradient(-5, -2.5, 5, 2.5);
      rGrad.addColorStop(0, '#FF5C8D');
      rGrad.addColorStop(0.5, '#C81042');
      rGrad.addColorStop(1, '#68041E');
      ctx.fillStyle = rGrad;
      ctx.beginPath();
      ctx.roundRect(-5.2, -2.4, 10.4, 4.8, 1);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 195, 215, 0.72)';
      ctx.lineWidth = 0.65;
      ctx.stroke();
      ctx.restore();
    };

    drawStone(31, -30, 0.72);
    drawStone(34, 26, -0.82);

    ctx.restore();

    // Central pallet pivot boss
    ctx.fillStyle = '#D5DDE7';
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  /**
   * Free-sprung 18k gold Balance Wheel + real-time breathing metallic blue
   * Parachrom-style Archimedean spiral hairspring at 4 Hz.
   */
  private drawBalanceAndHairspring(
    ctx: CanvasRenderingContext2D,
    state: MovementState,
    shX: number,
    shY: number,
  ): void {
    const bx = ESCAPEMENT.balanceX;
    const by = ESCAPEMENT.balanceY;
    const sprites = this.movementSprites!;
    const bSize = sprites.balanceHalfSize * 2;

    // Pre-baked soft shadow beneath balance wheel
    ctx.save();
    ctx.translate(bx + shX, by + shY);
    ctx.rotate(state.escapement.balanceAngle);
    ctx.drawImage(
      sprites.balanceWheelShadow,
      -sprites.balanceHalfSize,
      -sprites.balanceHalfSize,
      bSize,
      bSize,
    );
    ctx.restore();

    // 1. Oscillating 18k yellow gold balance wheel
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(state.escapement.balanceAngle);
    ctx.drawImage(
      sprites.balanceWheel,
      -sprites.balanceHalfSize,
      -sprites.balanceHalfSize,
      bSize,
      bSize,
    );
    ctx.restore();

    // 2. Real-time breathing metallic blue Parachrom-style Archimedean spiral hairspring
    const turns = 7.25;
    const rStart = 12.5;
    const rEnd = 52.0;
    const breath = state.escapement.hairspringBreath;
    const balAng = state.escapement.balanceAngle;
    const studAngle = Math.atan2(-20, -38);
    const totalTheta = turns * Math.PI * 2;
    const steps = 160;

    ctx.save();
    ctx.translate(bx, by);

    const traceSpiral = () => {
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const envelope = Math.sin(t * Math.PI);
        const r = rStart + (rEnd - rStart) * t + breath * 3.4 * envelope;
        const angle =
          studAngle - (1 - t) * totalTheta + balAng * Math.pow(1 - t, 1.35);
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    };

    // Soft cast shadow onto balance wheel spokes
    ctx.save();
    ctx.translate(2.2, 3.0);
    traceSpiral();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.52)';
    ctx.lineWidth = 2.0;
    ctx.stroke();
    ctx.restore();

    // Vibrant metallic niobium-zirconium Parachrom blue hairspring body
    const blueGrad = ctx.createLinearGradient(-rEnd, -rEnd, rEnd, rEnd);
    blueGrad.addColorStop(0.0, '#8AD0FF');
    blueGrad.addColorStop(0.28, '#2C7BE5');
    blueGrad.addColorStop(0.55, '#13449C');
    blueGrad.addColorStop(0.82, '#4BA0FF');
    blueGrad.addColorStop(1.0, '#1B55BA');

    traceSpiral();
    ctx.strokeStyle = blueGrad;
    ctx.lineWidth = 1.65;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Crisp metallic blue specular highlight glint
    traceSpiral();
    ctx.strokeStyle = 'rgba(182, 228, 255, 0.42)';
    ctx.lineWidth = 0.55;
    ctx.stroke();

    ctx.restore();
  }

  /**
   * Visible spring-loaded driving finger mounted on the 24-hour calendar wheel,
   * reaching toward the calendar indexing teeth for the instantaneous midnight jump.
   */
  private drawCalendarDrivingFinger(
    ctx: CanvasRenderingContext2D,
    state: MovementState,
  ): void {
    const cx = GEARS.cal24Wheel.x;
    const cy = GEARS.cal24Wheel.y;
    const fingerAngle = state.calendar.drivingFingerAngle;
    const fingerLen = 148;

    const traceFinger = () => {
      ctx.beginPath();
      ctx.moveTo(10, -4.5);
      ctx.lineTo(fingerLen - 16, -2.6);
      ctx.lineTo(fingerLen, -6.2);
      ctx.lineTo(fingerLen + 5, -1.5);
      ctx.lineTo(fingerLen - 12, 3.0);
      ctx.lineTo(10, 4.5);
      ctx.closePath();
    };

    // Fast offset shadow
    ctx.save();
    ctx.translate(cx + 2.5, cy + 3.5);
    ctx.rotate(fingerAngle);
    traceFinger();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(fingerAngle);
    const armGrad = ctx.createLinearGradient(0, -5, fingerLen, 5);
    armGrad.addColorStop(0.0, '#E8C66D');
    armGrad.addColorStop(0.55, '#B68F3C');
    armGrad.addColorStop(1.0, '#FFF1BE');
    ctx.fillStyle = armGrad;
    ctx.strokeStyle = 'rgba(30, 20, 6, 0.72)';
    ctx.lineWidth = 0.85;
    traceFinger();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Twin sculpted brushed-steel Ruby-Tipped Jumper Springs engaging the inner
   * indexing teeth of both the 7-day Weekday ring and the 31-day Date ring.
   */
  private drawJumperSprings(
    ctx: CanvasRenderingContext2D,
    deflection: number,
  ): void {
    const drawSingleJumper = (
      anchorAngle: number,
      anchorR: number,
      tipAngle: number,
      tipR: number,
      deflectDir: number,
    ) => {
      const ax = Math.cos(anchorAngle) * anchorR;
      const ay = Math.sin(anchorAngle) * anchorR;
      const effectiveTipR = tipR - deflection * 7.5 * deflectDir;
      const tx = Math.cos(tipAngle) * effectiveTipR;
      const ty = Math.sin(tipAngle) * effectiveTipR;
      const midA = (anchorAngle + tipAngle) * 0.5;
      const midR = (anchorR + effectiveTipR) * 0.5 - 10;
      const mx = Math.cos(midA) * midR;
      const my = Math.sin(midA) * midR;

      ctx.save();

      // Offset dark drop shadow (zero blur)
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.lineWidth = 6.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ax + 2, ay + 3);
      ctx.quadraticCurveTo(mx + 2, my + 3, tx + 2, ty + 3);
      ctx.stroke();

      // Tempered polished steel leaf spring body
      const sGrad = ctx.createLinearGradient(ax, ay, tx, ty);
      sGrad.addColorStop(0, '#DCE4EE');
      sGrad.addColorStop(0.5, '#8A94A3');
      sGrad.addColorStop(1, '#E6EDF5');
      ctx.strokeStyle = sGrad;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo(mx, my, tx, ty);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(18, 22, 28, 0.65)';
      ctx.lineWidth = 0.8;
      ctx.stroke();

      // Anchor screw on mainplate
      drawSlottedScrew(ctx, ax, ay, 5.2, anchorAngle + 0.5);

      // Triangular crimson synthetic ruby jumper beak engaging the calendar teeth
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(tipAngle);
      const rGrad = ctx.createLinearGradient(-4, -5, 8, 5);
      rGrad.addColorStop(0, '#FF6696');
      rGrad.addColorStop(0.5, '#C81042');
      rGrad.addColorStop(1, '#64041D');
      ctx.fillStyle = rGrad;
      ctx.beginPath();
      ctx.moveTo(-4, -5.5);
      ctx.lineTo(8.5, 0);
      ctx.lineTo(-4, 5.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 200, 220, 0.72)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
      ctx.restore();

      ctx.restore();
    };

    drawSingleJumper(-2.62, 270, -2.28, CALENDAR_GEOMETRY.dayInnerTeethRadius + 1, 1);
    drawSingleJumper(0.84, 326, 0.52, CALENDAR_GEOMETRY.dateInnerTeethRadius + 1, 1);
  }

  /**
   * Realistic glass Cyclops lens magnification distortion effect over the 3 o'clock
   * Date reading aperture. Zooms the active date numeral (~1.36x) inside a rounded
   * sapphire crystal dome with subtle barrel-edge refraction and angled glass sheen.
   */
  private drawCyclopsMagnifier(
    ctx: CanvasRenderingContext2D,
    state: MovementState,
    sprites: MovementSprites,
  ): void {
    const cx = 375;
    const cy = 0;
    const lensW = 60;
    const lensH = 50;
    const lensR = 13;

    ctx.save();

    // Subtle crystal dome outer edge shadow onto date bezel (zero blur)
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.roundRect(cx - lensW / 2 + 1.5, cy - lensH / 2 + 2.5, lensW, lensH, lensR);
    ctx.stroke();

    // Clip to rounded Cyclops sapphire lens profile
    ctx.beginPath();
    ctx.roundRect(cx - lensW / 2, cy - lensH / 2, lensW, lensH, lensR);
    ctx.clip();

    // Magnified (1.36x) composite of the rotating champagne Date ring centered at (375, 0)
    const mag = 1.36;
    const fullSize = sprites.fullHalfSize * 2;
    const fullOff = -sprites.fullHalfSize;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(mag, mag);
    ctx.translate(-cx, -cy);
    ctx.rotate(state.calendar.dateRingAngle);
    ctx.drawImage(sprites.dateRing, fullOff, fullOff, fullSize, fullSize);
    ctx.restore();

    // Subtle optical convex barrel-edge darkening around Cyclops glass rim
    const barrelGrad = ctx.createRadialGradient(cx, cy, lensH * 0.28, cx, cy, lensW * 0.62);
    barrelGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
    barrelGrad.addColorStop(0.72, 'rgba(130, 175, 255, 0.05)');
    barrelGrad.addColorStop(0.92, 'rgba(15, 20, 32, 0.22)');
    barrelGrad.addColorStop(1.0, 'rgba(8, 10, 16, 0.45)');
    ctx.fillStyle = barrelGrad;
    ctx.fillRect(cx - lensW / 2, cy - lensH / 2, lensW, lensH);

    // Crisp anti-reflective sapphire Cyclops curved specular highlight reacting to studio light
    const glintShiftX = Math.cos(this.lightAngle) * 7;
    const glintShiftY = Math.sin(this.lightAngle) * 5;
    const glintGrad = ctx.createLinearGradient(
      cx - 28 + glintShiftX,
      cy - 26 + glintShiftY,
      cx + 18 + glintShiftX,
      cy + 16 + glintShiftY,
    );
    glintGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.34)');
    glintGrad.addColorStop(0.32, 'rgba(220, 238, 255, 0.14)');
    glintGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.0)');
    glintGrad.addColorStop(1.0, 'rgba(180, 215, 255, 0.06)');
    ctx.fillStyle = glintGrad;
    ctx.fillRect(cx - lensW / 2, cy - lensH / 2, lensW, lensH);

    ctx.restore();

    // Crisp sapphire Cyclops bevel rim line
    ctx.save();
    ctx.strokeStyle = 'rgba(230, 240, 255, 0.36)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(cx - lensW / 2, cy - lensH / 2, lensW, lensH, lensR);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Subtle, unobtrusive metallic light-sheen sweep that responds gently to mouse
   * position (and defaults to a slow ambient studio light drift when idle).
   */
  private drawDynamicLightSheen(ctx: CanvasRenderingContext2D): void {
    const rBezelOut = CALENDAR_GEOMETRY.bezelOuterRadius;
    const rBezelIn = CALENDAR_GEOMETRY.bezelInnerRadius;
    const lx = Math.cos(this.lightAngle) * rBezelOut;
    const ly = Math.sin(this.lightAngle) * rBezelOut;

    ctx.save();

    // 1. Anisotropic specular glint riding around the 72-flute 18k gold bezel
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, rBezelOut, 0, Math.PI * 2);
    ctx.arc(0, 0, rBezelIn, 0, Math.PI * 2, true);
    ctx.clip('evenodd');

    const bezelSheen = ctx.createRadialGradient(
      lx * 0.92,
      ly * 0.92,
      12,
      lx * 0.72,
      ly * 0.72,
      300,
    );
    bezelSheen.addColorStop(0.0, 'rgba(255, 248, 214, 0.22)');
    bezelSheen.addColorStop(0.45, 'rgba(244, 214, 134, 0.08)');
    bezelSheen.addColorStop(1.0, 'rgba(244, 214, 134, 0.0)');
    ctx.fillStyle = bezelSheen;
    ctx.fillRect(-rBezelOut, -rBezelOut, rBezelOut * 2, rBezelOut * 2);
    ctx.restore();

    // 2. Ultra-subtle sapphire crystal curved reflection sweep across movement
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, rBezelIn, 0, Math.PI * 2);
    ctx.clip();

    const offset = (this.lightElevation - 0.35) * 140;
    const sweepGrad = ctx.createLinearGradient(
      lx * 0.85,
      ly * 0.85,
      -lx * 0.85,
      -ly * 0.85,
    );
    sweepGrad.addColorStop(0.0, 'rgba(232, 242, 255, 0.06)');
    sweepGrad.addColorStop(0.28, 'rgba(232, 242, 255, 0.02)');
    sweepGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.0)');
    sweepGrad.addColorStop(0.76, 'rgba(255, 244, 214, 0.02)');
    sweepGrad.addColorStop(1.0, 'rgba(255, 242, 206, 0.045)');
    ctx.translate(offset * 0.14, offset * 0.14);
    ctx.fillStyle = sweepGrad;
    ctx.fillRect(-rBezelIn, -rBezelIn, rBezelIn * 2, rBezelIn * 2);
    ctx.restore();

    ctx.restore();
  }
}
