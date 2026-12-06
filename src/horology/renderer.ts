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
  LightingMode,
  CircadianLighting,
  computeMovementState,
  computeCircadianLighting,
} from './kinematics';
import { createProceduralTextures, drawSlottedScrew } from './textures';
import { GearSpriteCache, buildGearSpriteCache } from './gears';
import { HandSprite, MovementSprites, buildMovementSprites } from './bridges';

export type CutawayMode = 'semi-open' | 'full-skeleton';
export type { LightingMode };

export interface EngineCallbacks {
  onCutawayChange?: (mode: CutawayMode) => void;
  onLightingChange?: (mode: LightingMode) => void;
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
  private isReady = false;
  private resizeObserver: ResizeObserver | null = null;

  private gearSprites: GearSpriteCache | null = null;
  private movementSprites: MovementSprites | null = null;

  private cutawayMode: CutawayMode = 'semi-open';
  private cutawayBlend = 0; // 0 = semi-open, 1 = full-skeleton

  private lightingMode: LightingMode = 'auto';
  private currentLighting: CircadianLighting = {
    ambient: 1,
    warmth: 0,
    moonCoolness: 0,
    lumeIntensity: 0,
  };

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

    // Parse optional hidden query parameters (?time=ISO, ?mode=full-skeleton, ?lighting=day|night)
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
      const lightingParam = params.get('lighting');
      if (lightingParam === 'day' || lightingParam === 'night' || lightingParam === 'auto') {
        this.lightingMode = lightingParam;
      }
    }

    // Initialize circadian lighting immediately to match local time / override (zero flash on load)
    this.currentLighting = computeCircadianLighting(
      new Date(Date.now() + this.timeOffsetMs),
      this.lightingMode,
    );

    this.handleResize = this.handleResize.bind(this);
    this.handlePointerMove = this.handlePointerMove.bind(this);
    this.tick = this.tick.bind(this);

    // Safe initial resize (handles 0x0 Sucrose mount gracefully without throwing)
    this.resize(true);
    window.addEventListener('resize', this.handleResize, { passive: true });
    window.addEventListener('pointermove', this.handlePointerMove, { passive: true });

    if (typeof ResizeObserver !== 'undefined') {
      try {
        this.resizeObserver = new ResizeObserver(() => {
          if (!this.destroyed) this.resize(false);
        });
        this.resizeObserver.observe(this.canvas);
      } catch {
        this.resizeObserver = null;
      }
    }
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
    if (this.resizeObserver) {
      try {
        this.resizeObserver.disconnect();
      } catch {
        // ignore observer disconnect error on teardown
      }
      this.resizeObserver = null;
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

  public getLightingMode(): LightingMode {
    return this.lightingMode;
  }

  public setLightingMode(mode: LightingMode): void {
    this.lightingMode = mode;
    this.callbacks.onLightingChange?.(mode);
  }

  public cycleLightingMode(): LightingMode {
    const order: LightingMode[] = ['auto', 'day', 'night'];
    const idx = order.indexOf(this.lightingMode);
    const next = order[(idx + 1) % order.length];
    this.setLightingMode(next);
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
    if (this.destroyed) return;
    try {
      const rect = this.canvas.getBoundingClientRect();
      const rawW = rect.width || window.innerWidth || 0;
      const rawH = rect.height || window.innerHeight || 0;

      // Gracefully defer initialization if Sucrose/WebView2 mounts with 0x0 initial dimensions
      if (rawW < 2 || rawH < 2) {
        this.isReady = false;
        return;
      }

      const cssW = Math.round(rawW);
      const cssH = Math.round(rawH);
      // Cap DPR at 1.5x to prevent WebView2/CefSharp GPU VRAM spikes on high-DPI displays
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

      const targetW = Math.max(2, Math.round(cssW * dpr));
      const targetH = Math.max(2, Math.round(cssH * dpr));

      this.width = cssW;
      this.height = cssH;
      this.dpr = dpr;
      if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
        this.canvas.width = targetW;
        this.canvas.height = targetH;
      }

      this.cx = cssW * 0.5;
      this.cy = cssH * 0.5;

      // Generous dark obsidian margin so desktop icons remain crisp and readable at 2560x1440
      const targetDiameter = Math.min(cssH * 0.76, cssW * 0.66);
      this.scale = targetDiameter / (MOVEMENT_RADIUS * 2);

      // Keep offscreen watch sprites tightly sized to the watch radius (capped at 1.5 px/unit)
      const desiredPxPerUnit = Math.max(0.75, Math.min(1.5, this.scale * dpr));
      if (
        forceRebuild ||
        !this.gearSprites ||
        !this.movementSprites ||
        Math.abs(desiredPxPerUnit - this.spritePxPerUnit) / this.spritePxPerUnit > 0.18
      ) {
        this.spritePxPerUnit = desiredPxPerUnit;
        const textures = createProceduralTextures(512);
        this.gearSprites = buildGearSpriteCache(desiredPxPerUnit);
        this.movementSprites = buildMovementSprites(textures, desiredPxPerUnit);
      }

      this.isReady = true;
    } catch {
      this.isReady = false;
    }
  }

  /**
   * Direct GPU radial vignette backdrop (#08090B to #121418 in day, dimming smoothly
   * to atmospheric low-ambient moonlight at night) — zero offscreen full-screen VRAM!
   */
  private drawBackdrop(ctx: CanvasRenderingContext2D, lighting: CircadianLighting): void {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const rMax = Math.hypot(w, h) * 0.56;
    const a = lighting.ambient;
    const cool = lighting.moonCoolness;

    const c0r = Math.round(7 + 11 * a);
    const c0g = Math.round(9 + 11 * a + 2 * cool);
    const c0b = Math.round(13 + 11 * a + 5 * cool);

    const c1r = Math.round(5 + 8 * a);
    const c1g = Math.round(6 + 9 * a + 1 * cool);
    const c1b = Math.round(8 + 11 * a + 3 * cool);

    const c2r = Math.round(3 + 5 * a);
    const c2g = Math.round(4 + 5 * a);
    const c2b = Math.round(5 + 6 * a + 2 * cool);

    const grad = ctx.createRadialGradient(w * 0.5, h * 0.48, rMax * 0.04, w * 0.5, h * 0.5, rMax);
    grad.addColorStop(0.0, `rgb(${c0r}, ${c0g}, ${c0b})`);
    grad.addColorStop(0.45, `rgb(${c1r}, ${c1g}, ${c1b})`);
    grad.addColorStop(1.0, `rgb(${c2r}, ${c2g}, ${c2b})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  private tick(nowMs: number): void {
    if (this.destroyed) return;
    const frameStart = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    // If Sucrose mounted initially at 0x0, retry resize safely until non-zero bounds arrive
    if (!this.isReady) {
      this.resize(true);
    }

    if (this.isReady) {
      // Smoothly transition bridge cutaway state
      const targetBlend = this.cutawayMode === 'full-skeleton' ? 1 : 0;
      const blendStep = 1 - Math.exp(-dt * 14);
      this.cutawayBlend += (targetBlend - this.cutawayBlend) * blendStep;
      if (Math.abs(targetBlend - this.cutawayBlend) < 0.004) {
        this.cutawayBlend = targetBlend;
      }

      // Smoothly interpolate circadian lighting curve (instantaneous on system time, silky on manual toggle)
      const currentDate = new Date(Date.now() + this.timeOffsetMs);
      const targetLight = computeCircadianLighting(currentDate, this.lightingMode);
      const litStep = 1 - Math.exp(-dt * 8.5);
      this.currentLighting = {
        ambient: this.currentLighting.ambient + (targetLight.ambient - this.currentLighting.ambient) * litStep,
        warmth: this.currentLighting.warmth + (targetLight.warmth - this.currentLighting.warmth) * litStep,
        moonCoolness: this.currentLighting.moonCoolness + (targetLight.moonCoolness - this.currentLighting.moonCoolness) * litStep,
        lumeIntensity: this.currentLighting.lumeIntensity + (targetLight.lumeIntensity - this.currentLighting.lumeIntensity) * litStep,
      };
      if (Math.abs(targetLight.ambient - this.currentLighting.ambient) < 0.002) {
        this.currentLighting = targetLight;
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

      const state = computeMovementState(currentDate);
      this.renderFrame(state, this.currentLighting);
    }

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

  private renderFrame(state: MovementState, lighting: CircadianLighting): void {
    const ctx = this.ctx;
    const gears = this.gearSprites;
    const sprites = this.movementSprites;
    if (!gears || !sprites || this.canvas.width < 2 || this.canvas.height < 2) return;

    // 1. Matte obsidian vignette backdrop (direct GPU radial gradient — zero offscreen VRAM)
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.drawBackdrop(ctx, lighting);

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

    // Tightly-sized horizontal Caliber 3255 traverse Balance Bridge across 6 o'clock + cast shadow
    const bb = sprites.balanceBridge;
    ctx.drawImage(
      bb.shadowCanvas,
      bb.centerX - bb.halfW + shX * 1.45,
      bb.centerY - bb.halfH + shY * 1.45,
      bb.halfW * 2,
      bb.halfH * 2,
    );
    ctx.drawImage(
      bb.canvas,
      bb.centerX - bb.halfW,
      bb.centerY - bb.halfH,
      bb.halfW * 2,
      bb.halfH * 2,
    );

    // Gold-framed 12 o'clock Day Arc & 3 o'clock Date Reading Apertures + applied baton indices
    ctx.drawImage(sprites.apertureFrames, fullOff, fullOff, fullSize, fullSize);

    // 9. Subtle Realistic Glass Cyclops Lens Magnification Distortion (1.15x) at 3 o'clock Date Aperture
    this.drawCyclopsMagnifier(ctx, state, sprites);

    // 10. Circadian Ambient Dimming on Movement & Bezel (smooth Day -> Evening -> ~38% Night -> Dawn)
    this.drawCircadianMovementAtmosphere(ctx, lighting);

    // 11. Subtle Physical Radium-Green Light-Spill on Dial & Gears IMMEDIATELY UNDER the glowing hands & markers
    if (lighting.lumeIntensity > 0.005) {
      this.drawRadiumDialLightSpill(ctx, state, sprites, lighting.lumeIntensity);
      this.drawRadiumMarkerGlow(ctx, lighting.lumeIntensity);
    }

    // 12. Polished 18k Yellow Gold Baton Hands (with circadian metal dimming & radium-green lume glow)
    this.drawHand(ctx, sprites.hourHand, state.hands.hour, shX * 2.1, shY * 2.1, lighting);
    this.drawHand(ctx, sprites.minuteHand, state.hands.minute, shX * 2.6, shY * 2.6, lighting);
    this.drawHand(ctx, sprites.secondHand, state.hands.second, shX * 3.1, shY * 3.1, lighting);

    // 13. Subtle Dynamic Metallic Light-Sheen, Fluted Specular Hotspots & Sapphire Crystal Reflection
    this.drawDynamicLightSheen(ctx, lighting);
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
    hand: HandSprite,
    angle: number,
    shX: number,
    shY: number,
    lighting: CircadianLighting,
  ): void {
    // 1. Tightly-sized pre-baked soft drop shadow
    ctx.save();
    ctx.translate(shX, shY);
    ctx.rotate(angle);
    ctx.drawImage(hand.shadowCanvas, -hand.originX, -hand.originY, hand.width, hand.height);
    ctx.restore();

    // 2. Faceted 18k yellow gold hand body
    ctx.save();
    ctx.rotate(angle);
    ctx.drawImage(hand.canvas, -hand.originX, -hand.originY, hand.width, hand.height);

    // 3. Match gold hand metal brightness to circadian ambient level so hands never look pasted on at night
    const dimAlpha = (1 - lighting.ambient) * 0.88;
    if (dimAlpha > 0.005) {
      ctx.fillStyle = `rgba(6, 10, 18, ${dimAlpha.toFixed(3)})`;
      if (hand.pipX !== undefined) {
        ctx.beginPath();
        ctx.moveTo(-hand.tail, -3.4);
        ctx.lineTo(0, -3.2);
        ctx.lineTo(hand.length, -1.0);
        ctx.lineTo(hand.length, 1.0);
        ctx.lineTo(0, 3.2);
        ctx.lineTo(-hand.tail, 3.4);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.arc(-hand.tail + 12, 0, 9.8, 0, Math.PI * 2);
        ctx.arc(0, 0, 10.6, 0, Math.PI * 2);
        ctx.arc(hand.pipX, 0, 8.0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(-hand.tail - 1.5, -hand.baseHalfW * 0.74 - 1);
        ctx.lineTo(0, -hand.baseHalfW - 1);
        ctx.lineTo(hand.length - 10, -hand.tipHalfW - 1);
        ctx.lineTo(hand.length + 1.5, 0);
        ctx.lineTo(hand.length - 10, hand.tipHalfW + 1);
        ctx.lineTo(0, hand.baseHalfW + 1);
        ctx.lineTo(-hand.tail - 1.5, hand.baseHalfW * 0.74 + 1);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, 0, hand.baseHalfW * 1.52, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 4. Soft Vintage Radium-Green Photoluminescent Hand Glow (#C5F5A4 core + #66CC66 bloom)
    const lume = lighting.lumeIntensity;
    if (lume > 0.005) {
      ctx.save();
      ctx.shadowColor = `rgba(102, 204, 102, ${(0.88 * lume).toFixed(3)})`;
      ctx.shadowBlur = 11 * lume;

      if (hand.pipX !== undefined) {
        // Seconds lollipop radium pip
        const pipGrad = ctx.createRadialGradient(hand.pipX, 0, 0.4, hand.pipX, 0, 5.4);
        pipGrad.addColorStop(0.0, `rgba(232, 255, 214, ${(0.98 * lume).toFixed(3)})`);
        pipGrad.addColorStop(0.55, `rgba(197, 245, 164, ${(0.96 * lume).toFixed(3)})`);
        pipGrad.addColorStop(1.0, `rgba(102, 204, 102, ${(0.86 * lume).toFixed(3)})`);
        ctx.fillStyle = pipGrad;
        ctx.beginPath();
        ctx.arc(hand.pipX, 0, 5.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Hour / Minute vintage radium baton inlay
        const w = hand.lumeHalfW;
        const coreGrad = ctx.createLinearGradient(hand.lumeStart, -w, hand.lumeStart, w);
        coreGrad.addColorStop(0.0, `rgba(140, 224, 124, ${(0.92 * lume).toFixed(3)})`);
        coreGrad.addColorStop(0.5, `rgba(197, 245, 164, ${(0.98 * lume).toFixed(3)})`);
        coreGrad.addColorStop(1.0, `rgba(140, 224, 124, ${(0.92 * lume).toFixed(3)})`);
        ctx.fillStyle = coreGrad;
        ctx.beginPath();
        ctx.roundRect(hand.lumeStart, -w, hand.lumeEnd - hand.lumeStart, w * 2, w * 0.55);
        ctx.fill();

        // Crisp luminous #E5FFD2 vintage radium center spine
        ctx.shadowBlur = 0;
        ctx.fillStyle = `rgba(229, 255, 210, ${(0.62 * lume).toFixed(3)})`;
        ctx.beginPath();
        ctx.roundRect(
          hand.lumeStart + 2.5,
          -w * 0.36,
          hand.lumeEnd - hand.lumeStart - 5,
          w * 0.72,
          w * 0.35,
        );
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * Applies circadian dimming (~38% atmospheric moonlight at night so every gear tooth
   * and 904L steel chamfer remains visible) plus golden evening warmth & cool moonlight rim.
   */
  private drawCircadianMovementAtmosphere(
    ctx: CanvasRenderingContext2D,
    lighting: CircadianLighting,
  ): void {
    const rBezelOut = CALENDAR_GEOMETRY.bezelOuterRadius + 4;
    const dimStrength = 1 - lighting.ambient; // 0 in day, 0.62 at night (~38% remaining brightness)
    if (dimStrength < 0.002 && lighting.warmth < 0.005) return;

    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, rBezelOut, 0, Math.PI * 2);
    ctx.clip();

    // 1. Unified ambient attenuation veil (tinted subtly cool midnight-slate at night)
    if (dimStrength > 0.002) {
      const cool = lighting.moonCoolness;
      const r = Math.round(8 - 3 * cool);
      const g = Math.round(10 + 1 * cool);
      const b = Math.round(14 + 12 * cool);
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${(dimStrength * 0.95).toFixed(3)})`;
      ctx.fillRect(-rBezelOut, -rBezelOut, rBezelOut * 2, rBezelOut * 2);
    }

    // 2. Evening / Dawn warm golden-hour studio specular wash
    if (lighting.warmth > 0.005) {
      const lx = Math.cos(this.lightAngle) * rBezelOut * 0.75;
      const ly = Math.sin(this.lightAngle) * rBezelOut * 0.75;
      const warmGrad = ctx.createRadialGradient(lx, ly, 40, 0, 0, rBezelOut * 1.15);
      warmGrad.addColorStop(0.0, `rgba(255, 198, 118, ${(0.18 * lighting.warmth).toFixed(3)})`);
      warmGrad.addColorStop(0.55, `rgba(235, 158, 72, ${(0.07 * lighting.warmth).toFixed(3)})`);
      warmGrad.addColorStop(1.0, 'rgba(180, 108, 42, 0.0)');
      ctx.fillStyle = warmGrad;
      ctx.fillRect(-rBezelOut, -rBezelOut, rBezelOut * 2, rBezelOut * 2);
    }

    // 3. Subtle cool moonlight directional catch-light at night so steel bevels & gears stay sculptural
    if (lighting.moonCoolness > 0.01) {
      const lx = Math.cos(this.lightAngle) * rBezelOut * 0.8;
      const ly = Math.sin(this.lightAngle) * rBezelOut * 0.8;
      const moonGrad = ctx.createRadialGradient(lx, ly, 24, lx * 0.35, ly * 0.35, rBezelOut * 1.05);
      moonGrad.addColorStop(0.0, `rgba(178, 208, 245, ${(0.11 * lighting.moonCoolness).toFixed(3)})`);
      moonGrad.addColorStop(0.55, `rgba(130, 166, 212, ${(0.04 * lighting.moonCoolness).toFixed(3)})`);
      moonGrad.addColorStop(1.0, 'rgba(80, 112, 160, 0.0)');
      ctx.fillStyle = moonGrad;
      ctx.fillRect(-rBezelOut, -rBezelOut, rBezelOut * 2, rBezelOut * 2);
    }

    ctx.restore();
  }

  /**
   * Subtle physical green photoluminescent light-spill reflected onto the dimmed dial,
   * bridges, and spinning gears immediately underneath the glowing radium hands & markers.
   * Rendered strictly with soft radial gradients (zero ctx.filter blur).
   */
  private drawRadiumDialLightSpill(
    ctx: CanvasRenderingContext2D,
    state: MovementState,
    sprites: MovementSprites,
    lume: number,
  ): void {
    const rDial = CALENDAR_GEOMETRY.bezelInnerRadius;
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, rDial, 0, Math.PI * 2);
    ctx.clip();

    const paintLinearSpill = (
      angle: number,
      startR: number,
      endR: number,
      radiusY: number,
      peakAlpha: number,
    ) => {
      const midR = (startR + endR) * 0.5;
      const halfLen = (endR - startR) * 0.5 + radiusY * 0.45;
      ctx.save();
      ctx.rotate(angle);
      ctx.translate(midR, 0);
      ctx.scale(halfLen / radiusY, 1);
      const g = ctx.createRadialGradient(0, 0, radiusY * 0.08, 0, 0, radiusY);
      g.addColorStop(0.0, `rgba(102, 204, 102, ${(peakAlpha * lume).toFixed(3)})`);
      g.addColorStop(0.42, `rgba(102, 204, 102, ${(peakAlpha * 0.42 * lume).toFixed(3)})`);
      g.addColorStop(1.0, 'rgba(102, 204, 102, 0.0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, radiusY, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    // Soft green reflection pools cast onto gears & bridges under Hour & Minute hands
    paintLinearSpill(
      state.hands.hour,
      sprites.hourHand.lumeStart,
      sprites.hourHand.lumeEnd,
      46,
      0.17,
    );
    paintLinearSpill(
      state.hands.minute,
      sprites.minuteHand.lumeStart,
      sprites.minuteHand.lumeEnd,
      42,
      0.16,
    );

    // Localized soft green spill beneath the sweeping Seconds lollipop pip
    const pipX = sprites.secondHand.pipX ?? 282;
    ctx.save();
    ctx.rotate(state.hands.second);
    const pipSpill = ctx.createRadialGradient(pipX, 0, 2, pipX, 0, 34);
    pipSpill.addColorStop(0.0, `rgba(102, 204, 102, ${(0.18 * lume).toFixed(3)})`);
    pipSpill.addColorStop(0.48, `rgba(102, 204, 102, ${(0.06 * lume).toFixed(3)})`);
    pipSpill.addColorStop(1.0, 'rgba(102, 204, 102, 0.0)');
    ctx.fillStyle = pipSpill;
    ctx.beginPath();
    ctx.arc(pipX, 0, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Delicate green light-spill along the rehaut & chapter ring around all 12 glowing hour indices
    for (let h = 0; h < 12; h++) {
      const a = -Math.PI / 2 + (h / 12) * Math.PI * 2;
      const rMarker = h === 0 || h === 3 ? 416 : 408;
      const mx = Math.cos(a) * rMarker;
      const my = Math.sin(a) * rMarker;
      const haloR = h === 0 ? 30 : 28;
      const g = ctx.createRadialGradient(mx, my, 2, mx, my, haloR);
      g.addColorStop(0.0, `rgba(102, 204, 102, ${(0.18 * lume).toFixed(3)})`);
      g.addColorStop(0.5, `rgba(102, 204, 102, ${(0.06 * lume).toFixed(3)})`);
      g.addColorStop(1.0, 'rgba(102, 204, 102, 0.0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(mx, my, haloR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  /**
   * Photoluminescent vintage radium-green glow (#C5F5A4 core + soft #66CC66 bloom)
   * on all 12 hour markers and the 12 o'clock coronet marker.
   */
  private drawRadiumMarkerGlow(ctx: CanvasRenderingContext2D, lume: number): void {
    const rRehautIn = 429;
    ctx.save();
    ctx.shadowColor = `rgba(102, 204, 102, ${(0.92 * lume).toFixed(3)})`;
    ctx.shadowBlur = 10 * lume;

    for (let h = 0; h < 12; h++) {
      const a = -Math.PI / 2 + (h / 12) * Math.PI * 2;
      ctx.save();
      ctx.rotate(a);

      if (h === 0) {
        // 12 o'clock coronet vintage radium glow (luminous coronet jewel base + subtle tips bloom)
        ctx.translate(417.5, 0);
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = `rgba(197, 245, 164, ${(0.96 * lume).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(0, 4.3, 4.2, 2.2, 0, 0, Math.PI * 2);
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
          ctx.arc(tx, ty, 1.55, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (h === 3) {
        ctx.fillStyle = `rgba(197, 245, 164, ${(0.95 * lume).toFixed(3)})`;
        ctx.fillRect(411.8, -1.4, 9.4, 2.8);
      } else {
        const isMajor = h === 6 || h === 9;
        const len = isMajor ? 33 : 27;
        const halfW = isMajor ? 5.6 : 4.6;
        const xEnd = rRehautIn - 5;
        const xStart = xEnd - len;
        const lumePad = 3.2;
        const lumeHalfW = halfW * 0.48;

        ctx.fillStyle = `rgba(197, 245, 164, ${(0.96 * lume).toFixed(3)})`;
        ctx.fillRect(xStart + lumePad, -lumeHalfW, len - lumePad * 2, lumeHalfW * 2);

        // Soft bright radium center line
        ctx.fillStyle = `rgba(232, 255, 214, ${(0.65 * lume).toFixed(3)})`;
        ctx.fillRect(
          xStart + lumePad + 1.5,
          -lumeHalfW * 0.42,
          len - lumePad * 2 - 3,
          lumeHalfW * 0.84,
        );
      }

      ctx.restore();
    }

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
   * specular hotspots that respond gently to mouse/ambient light angle and circadian warmth.
   */
  private drawDynamicLightSheen(
    ctx: CanvasRenderingContext2D,
    lighting: CircadianLighting,
  ): void {
    const rBezelOut = CALENDAR_GEOMETRY.bezelOuterRadius;
    const rBezelIn = CALENDAR_GEOMETRY.bezelInnerRadius;
    const lx = Math.cos(this.lightAngle) * rBezelOut;
    const ly = Math.sin(this.lightAngle) * rBezelOut;
    const intensityScale = 0.45 + 0.55 * lighting.ambient;

    // Specular color shifts slightly warmer amber in evening & cooler champagne-silver at night
    const sr = Math.round(255 - 26 * lighting.moonCoolness);
    const sg = Math.round(252 - 18 * lighting.warmth - 16 * lighting.moonCoolness);
    const sb = Math.round(230 - 52 * lighting.warmth + 20 * lighting.moonCoolness);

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

      const nL = a0 + fluteStep * 0.25 - 1.02;
      const hitL =
        (Math.pow(Math.max(0, Math.cos(nL - keyA)), 9) * 0.44 +
          Math.pow(Math.max(0, Math.cos(nL - bounceA)), 10) * 0.22) *
        intensityScale;
      if (hitL > 0.025) {
        ctx.fillStyle = `rgba(${sr}, ${sg}, ${sb}, ${hitL.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(0, 0, rBezelOut - 1.5, a0, aPeak, false);
        ctx.arc(0, 0, rBezelIn + 1.5, aPeak, a0, true);
        ctx.closePath();
        ctx.fill();
      }

      const nR = aPeak + fluteStep * 0.25 + 1.02;
      const hitR =
        (Math.pow(Math.max(0, Math.cos(nR - keyA)), 9) * 0.44 +
          Math.pow(Math.max(0, Math.cos(nR - bounceA)), 10) * 0.22) *
        intensityScale;
      if (hitR > 0.025) {
        ctx.fillStyle = `rgba(${sr}, ${sg}, ${sb}, ${hitR.toFixed(3)})`;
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
    sweepGrad.addColorStop(0.0, `rgba(232, 242, 255, ${(0.06 * intensityScale).toFixed(3)})`);
    sweepGrad.addColorStop(0.28, `rgba(232, 242, 255, ${(0.02 * intensityScale).toFixed(3)})`);
    sweepGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.0)');
    sweepGrad.addColorStop(0.76, `rgba(${sr}, ${sg}, ${sb}, ${(0.02 * intensityScale).toFixed(3)})`);
    sweepGrad.addColorStop(1.0, `rgba(${sr}, ${sg}, ${sb}, ${(0.045 * intensityScale).toFixed(3)})`);
    ctx.translate(offset * 0.14, offset * 0.14);
    ctx.fillStyle = sweepGrad;
    ctx.fillRect(-rBezelIn, -rBezelIn, rBezelIn * 2, rBezelIn * 2);
    ctx.restore();

    ctx.restore();
  }
}
