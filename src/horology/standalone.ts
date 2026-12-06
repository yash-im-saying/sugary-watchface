/**
 * Zero-dependency standalone entry point bundled directly into the single
 * self-contained HTML file for Sucrose Wallpaper Engine.
 */

import { Caliber3255Engine, CutawayMode } from './renderer';

function initStandaloneWallpaper(): void {
  const canvas = document.getElementById('movement-canvas') as HTMLCanvasElement | null;
  const toggleBtn = document.getElementById('cutaway-toggle') as HTMLButtonElement | null;
  if (!canvas) return;

  const updateButtonUI = (mode: CutawayMode) => {
    if (!toggleBtn) return;
    const isFull = mode === 'full-skeleton';
    toggleBtn.setAttribute('aria-pressed', String(isFull));
    toggleBtn.dataset.mode = mode;
    toggleBtn.textContent = isFull
      ? 'Bridge Cutaway: Full Skeleton'
      : 'Bridge Cutaway: Semi-Open';
  };

  const engine = new Caliber3255Engine(canvas, {
    onCutawayChange: updateButtonUI,
  });

  updateButtonUI(engine.getCutawayMode());
  engine.start();

  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      engine.toggleCutaway();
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
