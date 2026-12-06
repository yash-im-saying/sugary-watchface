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

    // 8. Skeletonized 904L Steel Côtes de Genève Bridges + Deep Pre-Baked Cast Shadows onto Gears
    const bridgeShX = shX * 1.65;
    const bridgeShY = shY * 1.65;
    if (this.cutawayBlend < 0.999) {
      ctx.save();
      ctx.globalAlpha = 1 - this.cutawayBlend;
      ctx.drawImage(
        sprites.bridgesSemiOpenShadow,
        fullOff + bridgeShX,
        fullOff + bridgeShY,
        fullSize,
        fullSize,
      );
      ctx.drawImage(sprites.bridgesSemiOpen, fullOff, fullOff, fullSize, fullSize);
      ctx.restore();
    }
    if (this.cutawayBlend > 0.001) {
      ctx.save();
      ctx.globalAlpha = this.cutawayBlend;
      ctx.drawImage(
        sprites.bridgesFullSkeletonShadow,
        fullOff + bridgeShX,
        fullOff + bridgeShY,
        fullSize,
        fullSize,
      );
      ctx.drawImage(sprites.bridgesFullSkeleton, fullOff, fullOff, fullSize, fullSize);
      ctx.restore();
    }

    // Sculpted horizontal Caliber 3255 traverse Balance Bridge across 6 o'clock + deep cast shadow
    ctx.drawImage(
      sprites.balanceBridgeShadow,
      fullOff + shX * 1.45,
      fullOff + shY * 1.45,
      fullSize,
      fullSize,
    );
    ctx.drawImage(sprites.balanceBridge, fullOff, fullOff, fullSize, fullSize);

    // Gold-framed 12 o'clock Day Arc & 3 o'clock Date Reading Apertures + applied baton indices
    ctx.drawImage(sprites.apertureFrames, fullOff, fullOff, fullSize, fullSize);

    // 9. Subtle Realistic Glass Cyclops Lens Magnification Distortion (1.15x) at 3 o'clock Date Aperture
    this.drawCyclopsMagnifier(ctx, state, sprites);

    // 10. Polished 18k Yellow Gold Baton Hands (Hour, Minute, Center Seconds) + deep pre-baked soft shadows
    const handSize = sprites.handHalfSize * 2;
    const handOff = -sprites.handHalfSize;

    this.drawHand(ctx, sprites.hourHand, sprites.hourHandShadow, state.hands.hour, handOff, handSize, shX * 2.1, shY * 2.1);
    this.drawHand(ctx, sprites.minuteHand, sprites.minuteHandShadow, state.hands.minute, handOff, handSize, shX * 2.6, shY * 2.6);
    this.drawHand(ctx, sprites.secondHand, sprites.secondHandShadow, state.hands.second, handOff, handSize, shX * 3.1, shY * 3.1);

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
    const leverLen = distToBal - 14.5;

    // Crisp offset drop shadow pass (zero runtime blur)
    ctx.save();
    ctx.translate(px + shX * 1.15, py + shY * 1.15);
    ctx.rotate(state.escapement.palletAngle);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.58)';
    ctx.lineCap = 'round';
    ctx.save();
    ctx.rotate(toBalAngle);
    ctx.lineWidth = 7.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(leverLen, 0);
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.rotate(toEscAngle);
    ctx.lineWidth = 6.6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(6, -24, 22, -33.5);
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(10, 26, 28, 36.5);
    ctx.stroke();
    ctx.restore();
    ctx.restore();

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(state.escapement.palletAngle);

    // 1. Polished steel lever stem & forked horns engaging balance roller jewel
    ctx.save();
    ctx.rotate(toBalAngle);
    const steelGrad = ctx.createLinearGradient(0, -4.5, leverLen, 4.5);
    steelGrad.addColorStop(0.0, '#F6FAFF');
    steelGrad.addColorStop(0.45, '#B8C2D0');
    steelGrad.addColorStop(1.0, '#6B7482');
    ctx.fillStyle = steelGrad;
    ctx.strokeStyle = 'rgba(10, 13, 18, 0.88)';
    ctx.lineWidth = 0.95;

    ctx.beginPath();
    ctx.moveTo(0, -3.5);
    ctx.lineTo(leverLen - 8, -2.2);
    ctx.lineTo(leverLen + 2.5, -6.8);
    ctx.lineTo(leverLen + 4.8, -4.8);
    ctx.lineTo(leverLen - 1.5, -2.0);
    ctx.lineTo(leverLen - 1.5, 2.0);
    ctx.lineTo(leverLen + 4.8, 4.8);
    ctx.lineTo(leverLen + 2.5, 6.8);
    ctx.lineTo(leverLen - 8, 2.2);
    ctx.lineTo(0, 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 2. Sculpted steel anchor arms straddling the 20-tooth Escape Wheel rim (R = 52)
    ctx.save();
    ctx.rotate(toEscAngle);

    // Dark outline for crisp contrast against open mainplate void
    ctx.strokeStyle = 'rgba(10, 12, 18, 0.88)';
    ctx.lineWidth = 6.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(6, -24, 21, -32.5);
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(10, 26, 27, 35.5);
    ctx.stroke();

    // Satin-polished 904L steel anchor arms
    ctx.strokeStyle = '#E2EAF4';
    ctx.lineWidth = 4.2;
    ctx.stroke();

    // Bright specular ridge along steel anchor arms
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Entry & Exit Translucent Synthetic Crimson Ruby Pallet Stones locking escape teeth
    const drawStone = (sx: number, sy: number, rot: number) => {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(rot);
      const rGrad = ctx.createLinearGradient(-6, -3, 6, 3);
      rGrad.addColorStop(0.0, '#FF689B');
      rGrad.addColorStop(0.48, '#D81147');
      rGrad.addColorStop(1.0, '#6B0420');
      ctx.fillStyle = rGrad;
      ctx.beginPath();
      ctx.roundRect(-6.2, -2.8, 12.4, 5.6, 1.1);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 210, 226, 0.85)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.restore();
    };

    drawStone(22, -33.5, 0.64);
    drawStone(28, 36.5, -0.76);

    ctx.restore();

    // Central polished steel pallet pivot boss with crimson ruby cap
    ctx.fillStyle = '#E4ECF6';
    ctx.beginPath();
    ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(12, 15, 22, 0.82)';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    ctx.fillStyle = '#E21850';
    ctx.beginPath();
    ctx.arc(0, 0, 2.3, 0, Math.PI * 2);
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
   * Visible spring-loaded dual-step driving finger mounted on the 24-hour calendar wheel,
   * meshing visibly with both the inner 7-day star teeth and outer 31-day Date teeth.
   */
  private drawCalendarDrivingFinger(
    ctx: CanvasRenderingContext2D,
    state: MovementState,
  ): void {
    const cx = GEARS.cal24Wheel.x;
    const cy = GEARS.cal24Wheel.y;
    const fingerAngle = state.calendar.drivingFingerAngle;
    const dayLugLen = 142; // engages Day ring inner teeth at r = 286
    const dateTipLen = 196; // engages Date ring inner teeth at r = 340

    const traceFinger = () => {
      ctx.beginPath();
      ctx.moveTo(10, -5.2);
      ctx.lineTo(dayLugLen - 10, -3.2);
      // Secondary Day-ring driving lug
      ctx.lineTo(dayLugLen, -9.5);
      ctx.lineTo(dayLugLen + 7, -3.0);
      // Tapered arm out to Date-ring driving beak
      ctx.lineTo(dateTipLen - 14, -2.6);
      ctx.lineTo(dateTipLen, -7.2);
      ctx.lineTo(dateTipLen + 6, -1.2);
      ctx.lineTo(dateTipLen - 12, 3.2);
      ctx.lineTo(10, 5.2);
      ctx.closePath();
    };

    // Fast offset shadow
    ctx.save();
    ctx.translate(cx + 3.0, cy + 4.0);
    ctx.rotate(fingerAngle);
    traceFinger();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(fingerAngle);
    const armGrad = ctx.createLinearGradient(0, -7, dateTipLen, 6);
    armGrad.addColorStop(0.0, '#F5DC90');
    armGrad.addColorStop(0.38, '#C8A045');
    armGrad.addColorStop(0.72, '#8F6B20');
    armGrad.addColorStop(1.0, '#FFF5CC');
    ctx.fillStyle = armGrad;
    ctx.strokeStyle = 'rgba(22, 14, 3, 0.85)';
    ctx.lineWidth = 1.0;
    traceFinger();
    ctx.fill();
    ctx.stroke();

    // Small polished steel pivot collar on driving finger
    ctx.fillStyle = '#E2EAF4';
    ctx.beginPath();
    ctx.arc(24, 0, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /**
   * Twin sculpted satin-steel Ruby-Tipped Jumper Springs resting snugly inside
   * exact tooth valleys of both the 31-day Date ring and 7-day Weekday ring.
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
      const effectiveTipR = tipR - deflection * 8.0 * deflectDir;
      const tx = Math.cos(tipAngle) * effectiveTipR;
      const ty = Math.sin(tipAngle) * effectiveTipR;
      const midA = (anchorAngle + tipAngle) * 0.5;
      const midR = (anchorR + effectiveTipR) * 0.5 - (anchorR > 330 ? 2.5 : 10);
      const mx = Math.cos(midA) * midR;
      const my = Math.sin(midA) * midR;

      ctx.save();

      // Offset dark drop shadow (zero blur)
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.58)';
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ax + 2.5, ay + 3.5);
      ctx.quadraticCurveTo(mx + 2.5, my + 3.5, tx + 2.5, ty + 3.5);
      ctx.stroke();

      // Dark outer machined contour for crisp separation
      ctx.strokeStyle = 'rgba(12, 15, 22, 0.88)';
      ctx.lineWidth = 5.4;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo(mx, my, tx, ty);
      ctx.stroke();

      // Tempered satin 904L steel leaf spring body
      const sGrad = ctx.createLinearGradient(ax, ay, tx, ty);
      sGrad.addColorStop(0.0, '#F0F5FB');
      sGrad.addColorStop(0.5, '#A0AAB8');
      sGrad.addColorStop(1.0, '#EBF2FA');
      ctx.strokeStyle = sGrad;
      ctx.lineWidth = 3.6;
      ctx.stroke();

      // Specular bevel gleam along spring spine
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1.0;
      ctx.stroke();

      // Anchor screw securing jumper spring to mainplate
      drawSlottedScrew(ctx, ax, ay, 5.2, anchorAngle + 0.5);

      // Triangular crimson synthetic ruby jumper click beak nestled inside tooth valley
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(tipAngle);
      const rGrad = ctx.createLinearGradient(-5, -6, 10, 6);
      rGrad.addColorStop(0.0, '#FF709E');
      rGrad.addColorStop(0.45, '#D41146');
      rGrad.addColorStop(1.0, '#62041C');
      ctx.fillStyle = rGrad;
      ctx.beginPath();
      ctx.moveTo(-4.5, -5.8);
      ctx.lineTo(9.5, 0);
      ctx.lineTo(-4.5, 5.8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 212, 228, 0.84)';
      ctx.lineWidth = 0.85;
      ctx.stroke();
      ctx.restore();

      ctx.restore();
    };

    // Exact tooth-valley angles guaranteed to align for every day of week / day of month:
    // - Day ring (28 teeth): valleys at (k + 0.5) * 2π/28 -> k = -11 gives -10.5 * 2π/28 = -2.3562 rad (~10:30)
    const dayValleyAngle = (-10.5 * Math.PI * 2) / 28;
    // - Date ring (31 teeth): valleys at k * 2π/31 -> k = 3 gives 3 * 2π/31 = 0.6080 rad (~4:10, open lower-right channel)
    const dateValleyAngle = (3 * Math.PI * 2) / 31;

    drawSingleJumper(dayValleyAngle - 0.36, 260, dayValleyAngle, CALENDAR_GEOMETRY.dayInnerTeethRadius + 1.5, 1);
    drawSingleJumper(dateValleyAngle + 0.34, 342, dateValleyAngle, CALENDAR_GEOMETRY.dateInnerTeethRadius + 2.5, 1);
  }

  /**
   * Realistic glass Cyclops lens magnification distortion effect over the 3 o'clock
   * Date reading aperture. Magnifies the active date numeral (1.15x) inside a rounded
   * sapphire crystal dome with subtle barrel-edge refraction and angled glass reflection.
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
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.44)';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.roundRect(cx - lensW / 2 + 1.5, cy - lensH / 2 + 2.5, lensW, lensH, lensR);
    ctx.stroke();

    // Clip to rounded Cyclops sapphire lens profile
    ctx.beginPath();
    ctx.roundRect(cx - lensW / 2, cy - lensH / 2, lensW, lensH, lensR);
    ctx.clip();

    // Subtle 1.15x optical magnification of the rotating champagne Date ring centered at (375, 0)
    const mag = 1.15;
    const fullSize = sprites.fullHalfSize * 2;
    const fullOff = -sprites.fullHalfSize;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(mag, mag);
    ctx.translate(-cx, -cy);
    ctx.rotate(state.calendar.dateRingAngle);
    ctx.drawImage(sprites.dateRing, fullOff, fullOff, fullSize, fullSize);
    ctx.restore();

    // Subtle optical convex barrel-edge refraction around Cyclops glass rim
    const barrelGrad = ctx.createRadialGradient(cx, cy, lensH * 0.28, cx, cy, lensW * 0.62);
    barrelGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
    barrelGrad.addColorStop(0.72, 'rgba(130, 178, 255, 0.06)');
    barrelGrad.addColorStop(0.92, 'rgba(15, 20, 32, 0.22)');
    barrelGrad.addColorStop(1.0, 'rgba(8, 10, 16, 0.46)');
    ctx.fillStyle = barrelGrad;
    ctx.fillRect(cx - lensW / 2, cy - lensH / 2, lensW, lensH);

    // Crisp anti-reflective sapphire Cyclops curved glass reflection reacting to studio light
    const glintShiftX = Math.cos(this.lightAngle) * 7;
    const glintShiftY = Math.sin(this.lightAngle) * 5;
    const glintGrad = ctx.createLinearGradient(
      cx - 28 + glintShiftX,
      cy - 26 + glintShiftY,
      cx + 18 + glintShiftX,
      cy + 16 + glintShiftY,
    );
    glintGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.38)');
    glintGrad.addColorStop(0.3, 'rgba(225, 240, 255, 0.16)');
    glintGrad.addColorStop(0.44, 'rgba(255, 255, 255, 0.0)');
    glintGrad.addColorStop(1.0, 'rgba(180, 215, 255, 0.08)');
    ctx.fillStyle = glintGrad;
    ctx.fillRect(cx - lensW / 2, cy - lensH / 2, lensW, lensH);

    ctx.restore();

    // Crisp sapphire Cyclops bevel rim reflection
    ctx.save();
    ctx.strokeStyle = 'rgba(232, 242, 255, 0.44)';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.roundRect(cx - lensW / 2, cy - lensH / 2, lensW, lensH, lensR);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Subtle, unobtrusive metallic light-sheen sweep + dynamic per-flute 3D bezel
   * specular hotspots that respond gently to mouse/ambient light angle.
   */
  private drawDynamicLightSheen(ctx: CanvasRenderingContext2D): void {
    const rBezelOut = CALENDAR_GEOMETRY.bezelOuterRadius;
    const rBezelIn = CALENDAR_GEOMETRY.bezelInnerRadius;
    const lx = Math.cos(this.lightAngle) * rBezelOut;
    const ly = Math.sin(this.lightAngle) * rBezelOut;

    ctx.save();

    // 1. Dynamic 3D per-flute triangular-facet specular hotspots shifting with ambient/mouse light
    const flutes = 72;
    const fluteStep = (Math.PI * 2) / flutes;
    const keyA = this.lightAngle;
    const bounceA = this.lightAngle + Math.PI;

    ctx.save();
    for (let i = 0; i < flutes; i++) {
      const a0 = i * fluteStep;
      const aPeak = a0 + fluteStep * 0.5;
      const a1 = a0 + fluteStep;

      // Left sloped facet specular hit
      const nL = a0 + fluteStep * 0.25 - 1.02;
      const hitL =
        Math.pow(Math.max(0, Math.cos(nL - keyA)), 9) * 0.44 +
        Math.pow(Math.max(0, Math.cos(nL - bounceA)), 10) * 0.22;
      if (hitL > 0.03) {
        ctx.fillStyle = `rgba(255, 252, 230, ${hitL.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(0, 0, rBezelOut - 1.5, a0, aPeak, false);
        ctx.arc(0, 0, rBezelIn + 1.5, aPeak, a0, true);
        ctx.closePath();
        ctx.fill();
      }

      // Right sloped facet specular hit
      const nR = aPeak + fluteStep * 0.25 + 1.02;
      const hitR =
        Math.pow(Math.max(0, Math.cos(nR - keyA)), 9) * 0.44 +
        Math.pow(Math.max(0, Math.cos(nR - bounceA)), 10) * 0.22;
      if (hitR > 0.03) {
        ctx.fillStyle = `rgba(255, 252, 230, ${hitR.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(0, 0, rBezelOut - 1.5, aPeak, a1, false);
        ctx.arc(0, 0, rBezelIn + 1.5, a1, aPeak, true);
        ctx.closePath();
        ctx.fill();
      }
    }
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
