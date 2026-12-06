/**
 * Procedural horological surface textures & micro-hardware painters.
 * Zero external image assets — all brushed steel, perlage, Côtes de Genève,
 * satin 18k gold, ruby chatons, and bevel-slotted screws are generated onto
 * offscreen canvases at startup.
 */

export function createOffscreenCanvas(
  width: number,
  height: number,
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(width));
  c.height = Math.max(1, Math.round(height));
  return c;
}

/** Deterministic fast PRNG for crisp repeatable brushed metal grain */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ProceduralTextures {
  perlage: HTMLCanvasElement;
  cotesDeGeneve: HTMLCanvasElement;
  brushedSteel: HTMLCanvasElement;
  satinGold: HTMLCanvasElement;
}

/**
 * Circular graining (Perlage) for the 904L stainless steel mainplate.
 */
function buildPerlageTexture(size: number): HTMLCanvasElement {
  const canvas = createOffscreenCanvas(size, size);
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(325501);

  // Deep rhodium-steel base
  ctx.fillStyle = '#252A31';
  ctx.fillRect(0, 0, size, size);

  const swirlR = Math.max(12, size * 0.042);
  const stepX = swirlR * 1.15;
  const stepY = swirlR * 0.96;

  for (let row = -2; row * stepY <= size + swirlR * 2; row++) {
    const offsetX = (row & 1) * (stepX * 0.5);
    for (let col = -2; col * stepX <= size + swirlR * 2; col++) {
      const cx = col * stepX + offsetX;
      const cy = row * stepY;

      // Base metallic circular disc
      const grad = ctx.createRadialGradient(
        cx - swirlR * 0.28,
        cy - swirlR * 0.28,
        swirlR * 0.08,
        cx,
        cy,
        swirlR,
      );
      grad.addColorStop(0, 'rgba(176, 184, 196, 0.28)');
      grad.addColorStop(0.55, 'rgba(98, 106, 118, 0.16)');
      grad.addColorStop(0.85, 'rgba(30, 34, 41, 0.34)');
      grad.addColorStop(1, 'rgba(18, 21, 26, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, swirlR, 0, Math.PI * 2);
      ctx.fill();

      // Concentric fine-grain engine-turned scratch rings
      const rings = 5;
      for (let i = 1; i <= rings; i++) {
        const r = (swirlR * i) / rings;
        const startA = -2.35 + (rand() - 0.5) * 0.35;
        ctx.strokeStyle =
          i % 2 === 0
            ? 'rgba(220, 228, 238, 0.19)'
            : 'rgba(20, 24, 30, 0.24)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(cx, cy, r, startA, startA + Math.PI * 1.1);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(205, 214, 226, 0.12)';
        ctx.beginPath();
        ctx.arc(cx, cy, r, startA + Math.PI, startA + Math.PI * 1.75);
        ctx.stroke();
      }
    }
  }

  // Subtle global studio directional metallic falloff
  const sheen = ctx.createLinearGradient(0, 0, size, size);
  sheen.addColorStop(0, 'rgba(225, 232, 242, 0.12)');
  sheen.addColorStop(0.5, 'rgba(40, 46, 55, 0.04)');
  sheen.addColorStop(1, 'rgba(10, 12, 16, 0.28)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, size, size);

  return canvas;
}

/**
 * Côtes de Genève (Geneva Stripes) brushed 904L steel finish for upper bridges.
 */
function buildCotesDeGeneveTexture(size: number): HTMLCanvasElement {
  const canvas = createOffscreenCanvas(size, size);
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(325502);

  // Mid-tone steel base
  const baseGrad = ctx.createLinearGradient(0, 0, size, size);
  baseGrad.addColorStop(0, '#9EA6B2');
  baseGrad.addColorStop(0.35, '#777F8C');
  baseGrad.addColorStop(0.7, '#58606B');
  baseGrad.addColorStop(1, '#3D434D');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.translate(size * 0.5, size * 0.5);
  ctx.rotate(-0.22); // subtle classic Swiss horological stripe orientation
  ctx.translate(-size * 0.75, -size * 0.75);

  const span = size * 1.5;
  const bandW = Math.max(22, size * 0.056);

  for (let x = 0; x < span; x += bandW) {
    // Smooth asymmetric cylindrical luminance ribbon across each Geneva stripe
    const bandGrad = ctx.createLinearGradient(x, 0, x + bandW, 0);
    bandGrad.addColorStop(0.0, 'rgba(22, 26, 32, 0.52)');
    bandGrad.addColorStop(0.08, 'rgba(218, 226, 236, 0.36)');
    bandGrad.addColorStop(0.28, 'rgba(182, 190, 202, 0.24)');
    bandGrad.addColorStop(0.62, 'rgba(72, 79, 90, 0.18)');
    bandGrad.addColorStop(0.92, 'rgba(32, 37, 45, 0.42)');
    bandGrad.addColorStop(1.0, 'rgba(14, 17, 22, 0.62)');
    ctx.fillStyle = bandGrad;
    ctx.fillRect(x, 0, bandW, span);

    // Fine curved abrasive wheel arcs characteristic of real Côtes de Genève
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, 0, bandW, span);
    ctx.clip();

    const arcR = bandW * 1.15;
    for (let y = -bandW; y < span + bandW; y += 2.6) {
      const bright = rand() > 0.48;
      ctx.strokeStyle = bright
        ? `rgba(235, 241, 248, ${0.04 + rand() * 0.08})`
        : `rgba(18, 22, 28, ${0.05 + rand() * 0.09})`;
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.arc(x + bandW * 0.5, y + arcR * 0.72, arcR, -Math.PI * 0.78, -Math.PI * 0.22);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore();

  // Overall top-left studio lighting sheen
  const light = ctx.createLinearGradient(0, 0, size, size);
  light.addColorStop(0, 'rgba(245, 248, 255, 0.16)');
  light.addColorStop(0.45, 'rgba(180, 190, 204, 0.02)');
  light.addColorStop(1, 'rgba(12, 15, 20, 0.28)');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, size, size);

  return canvas;
}

/**
 * Fine directional brushed 904L stainless steel.
 */
function buildBrushedSteelTexture(size: number): HTMLCanvasElement {
  const canvas = createOffscreenCanvas(size, size);
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(325503);

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#C5CCD5');
  grad.addColorStop(0.32, '#8F97A3');
  grad.addColorStop(0.65, '#666E79');
  grad.addColorStop(1, '#414751');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < size * 4; i++) {
    const y = rand() * size;
    const x = rand() * size;
    const len = 30 + rand() * (size * 0.55);
    const bright = rand() > 0.5;
    ctx.strokeStyle = bright
      ? `rgba(240, 245, 252, ${0.04 + rand() * 0.1})`
      : `rgba(18, 22, 28, ${0.05 + rand() * 0.1})`;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y);
    ctx.stroke();
  }

  return canvas;
}

/**
 * Satin 18k yellow gold with realistic brushed metallic grain.
 */
function buildSatinGoldTexture(size: number): HTMLCanvasElement {
  const canvas = createOffscreenCanvas(size, size);
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(325504);

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0.0, '#F5E3A3');
  grad.addColorStop(0.24, '#D9B864');
  grad.addColorStop(0.52, '#B68F3C');
  grad.addColorStop(0.78, '#DFBE6B');
  grad.addColorStop(1.0, '#7E5D1E');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < size * 3.5; i++) {
    const y = rand() * size;
    const x = rand() * size;
    const len = 24 + rand() * (size * 0.45);
    const bright = rand() > 0.46;
    ctx.strokeStyle = bright
      ? `rgba(255, 246, 208, ${0.06 + rand() * 0.11})`
      : `rgba(74, 50, 12, ${0.06 + rand() * 0.11})`;
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + 0.3);
    ctx.stroke();
  }

  return canvas;
}

export function createProceduralTextures(size = 512): ProceduralTextures {
  return {
    perlage: buildPerlageTexture(size),
    cotesDeGeneve: buildCotesDeGeneveTexture(size),
    brushedSteel: buildBrushedSteelTexture(size),
    satinGold: buildSatinGoldTexture(size),
  };
}

/**
 * Translucent synthetic crimson ruby bearing set in a beveled 18k gold chaton.
 */
export function drawRubyChaton(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  withCenterPivot = true,
): void {
  ctx.save();
  ctx.translate(x, y);

  // Countersunk dark jewel seat
  ctx.fillStyle = 'rgba(8, 10, 14, 0.82)';
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.48, 0, Math.PI * 2);
  ctx.fill();

  // Polished 18k gold chaton outer bevel
  const chatonGrad = ctx.createLinearGradient(
    -radius * 1.35,
    -radius * 1.35,
    radius * 1.35,
    radius * 1.35,
  );
  chatonGrad.addColorStop(0, '#FFF1C2');
  chatonGrad.addColorStop(0.35, '#D7B257');
  chatonGrad.addColorStop(0.7, '#8A6620');
  chatonGrad.addColorStop(1, '#F2D88A');
  ctx.fillStyle = chatonGrad;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.36, 0, Math.PI * 2);
  ctx.fill();

  // Inner dark lip around the stone
  ctx.fillStyle = '#2A0510';
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.04, 0, Math.PI * 2);
  ctx.fill();

  // Deep translucent synthetic corundum ruby body
  const rubyGrad = ctx.createRadialGradient(
    -radius * 0.3,
    -radius * 0.3,
    radius * 0.08,
    0,
    0,
    radius,
  );
  rubyGrad.addColorStop(0, '#FF5C8A');
  rubyGrad.addColorStop(0.38, '#C81042');
  rubyGrad.addColorStop(0.78, '#7A0624');
  rubyGrad.addColorStop(1, '#3D0210');
  ctx.fillStyle = rubyGrad;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.96, 0, Math.PI * 2);
  ctx.fill();

  // Internal bottom-right caustic crescent refraction
  ctx.strokeStyle = 'rgba(255, 138, 175, 0.72)';
  ctx.lineWidth = Math.max(1, radius * 0.22);
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.64, 0.15, Math.PI * 0.68);
  ctx.stroke();

  // Sharp top-left specular gleam
  ctx.fillStyle = 'rgba(255, 240, 246, 0.92)';
  ctx.beginPath();
  ctx.ellipse(
    -radius * 0.34,
    -radius * 0.34,
    radius * 0.26,
    radius * 0.15,
    -Math.PI / 4,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  // Tiny hardened steel arbor pivot tip inside jewel hole
  if (withCenterPivot) {
    const pivGrad = ctx.createRadialGradient(
      -radius * 0.1,
      -radius * 0.1,
      0,
      0,
      0,
      radius * 0.34,
    );
    pivGrad.addColorStop(0, '#F0F4F8');
    pivGrad.addColorStop(0.55, '#9BA4B0');
    pivGrad.addColorStop(1, '#303640');
    ctx.fillStyle = pivGrad;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.32, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Mirror-polished bevel-slotted stainless steel movement screw.
 */
export function drawSlottedScrew(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  slotAngle = 0.55,
): void {
  ctx.save();
  ctx.translate(x, y);

  // Countersink shadow rim
  ctx.fillStyle = 'rgba(6, 8, 11, 0.85)';
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.18, 0, Math.PI * 2);
  ctx.fill();

  // Outer chamfered bright collar
  const bevelGrad = ctx.createLinearGradient(-radius, -radius, radius, radius);
  bevelGrad.addColorStop(0, '#F2F6FA');
  bevelGrad.addColorStop(0.5, '#8A93A0');
  bevelGrad.addColorStop(1, '#323842');
  ctx.fillStyle = bevelGrad;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.04, 0, Math.PI * 2);
  ctx.fill();

  // Mirror-polished domed steel head
  const headGrad = ctx.createLinearGradient(
    -radius * 0.9,
    -radius * 0.9,
    radius * 0.9,
    radius * 0.9,
  );
  headGrad.addColorStop(0, '#E4EAF2');
  headGrad.addColorStop(0.32, '#B6BFC9');
  headGrad.addColorStop(0.68, '#666F7C');
  headGrad.addColorStop(1, '#A4AEBC');
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.88, 0, Math.PI * 2);
  ctx.fill();

  // Chamfered screw slot
  ctx.rotate(slotAngle);
  const slotW = radius * 1.66;
  const slotH = Math.max(1.4, radius * 0.26);

  // Bright lower bevel of slot
  ctx.fillStyle = 'rgba(244, 248, 255, 0.65)';
  ctx.fillRect(-slotW / 2, -slotH / 2 + 0.8, slotW, slotH);

  // Deep dark machined groove
  ctx.fillStyle = '#12151B';
  ctx.fillRect(-slotW / 2, -slotH / 2, slotW, slotH * 0.88);

  ctx.restore();
}
