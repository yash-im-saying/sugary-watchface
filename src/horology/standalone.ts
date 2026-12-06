/**
 * Zero-dependency standalone entry point bundled directly into the single
 * self-contained HTML file for Sucrose Wallpaper Engine.
 */

import { Caliber3255Engine, CutawayMode, LightingMode } from './renderer';

const LIGHTING_LABELS: Record<LightingMode, string> = {
  auto: 'Lighting: Auto',
  day: 'Lighting: Day',
  night: 'Lighting: Night',
};

function initStandaloneWallpaper(): void {
  const canvas = document.getElementById('movement-canvas') as HTMLCanvasElement | null;
  const toggleBtn = document.getElementById('cutaway-toggle') as HTMLButtonElement | null;
  const lightingBtn = document.getElementById('lighting-toggle') as HTMLButtonElement | null;
  if (!canvas) return;

  const updateCutawayUI = (mode: CutawayMode) => {
    if (!toggleBtn) return;
    const isFull = mode === 'full-skeleton';
    toggleBtn.setAttribute('aria-pressed', String(isFull));
    toggleBtn.dataset.mode = mode;
    toggleBtn.textContent = isFull
      ? 'Bridge Cutaway: Full Skeleton'
      : 'Bridge Cutaway: Semi-Open';
  };

  const updateLightingUI = (mode: LightingMode) => {
    if (!lightingBtn) return;
    lightingBtn.dataset.lighting = mode;
    lightingBtn.textContent = LIGHTING_LABELS[mode];
  };

  const engine = new Caliber3255Engine(canvas, {
    onCutawayChange: updateCutawayUI,
    onLightingChange: updateLightingUI,
  });

  updateCutawayUI(engine.getCutawayMode());
  updateLightingUI(engine.getLightingMode());
  engine.start();

  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      engine.toggleCutaway();
    });
  }

  if (lightingBtn) {
    lightingBtn.addEventListener('click', () => {
      engine.cycleLightingMode();
    });
  }

  window.addEventListener('beforeunload', () => {
    engine.destroy();
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initStandaloneWallpaper);
} else {
  initStandaloneWallpaper();
}
