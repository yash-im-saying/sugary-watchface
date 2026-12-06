import { useEffect, useRef, useState } from 'react';
import { Caliber3255Engine, CutawayMode, LightingMode } from './horology/renderer';

const LIGHTING_LABELS: Record<LightingMode, string> = {
  auto: 'Lighting: Auto',
  day: 'Lighting: Day',
  night: 'Lighting: Night',
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<Caliber3255Engine | null>(null);
  const [cutawayMode, setCutawayMode] = useState<CutawayMode>('semi-open');
  const [lightingMode, setLightingMode] = useState<LightingMode>('auto');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new Caliber3255Engine(canvas, {
      onCutawayChange: (mode) => setCutawayMode(mode),
      onLightingChange: (mode) => setLightingMode(mode),
    });
    engineRef.current = engine;
    setCutawayMode(engine.getCutawayMode());
    setLightingMode(engine.getLightingMode());
    engine.start();

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const handleToggleCutaway = () => {
    engineRef.current?.toggleCutaway();
  };

  const handleCycleLighting = () => {
    engineRef.current?.cycleLightingMode();
  };

  const isFullSkeleton = cutawayMode === 'full-skeleton';

  return (
    <main
      className="relative h-screen w-screen overflow-hidden bg-[#08090B] select-none"
      data-cutaway-mode={cutawayMode}
      data-lighting-mode={lightingMode}
    >
      <canvas
        ref={canvasRef}
        data-testid="movement-canvas"
        aria-label="Skeletonized Caliber 3255 mechanical wristwatch movement live wallpaper"
        className="block h-full w-full"
      />

      {/* Minimal, hidden-until-hovered bottom-right corner controls */}
      <div className="group fixed right-0 bottom-0 z-10 p-6 opacity-0 transition-opacity duration-200 hover:opacity-90 focus-within:opacity-90">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCycleLighting}
            className="cursor-pointer whitespace-nowrap shrink-0 rounded-md border border-[#CEAA58]/35 bg-[#0E1015]/92 px-3.5 py-2 text-xs font-medium tracking-wide text-[#E6DEC8] transition-colors duration-150 hover:border-[#EBC872]/75 hover:bg-[#14171E] hover:text-[#FAF3DF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E2BE66]/60"
          >
            {LIGHTING_LABELS[lightingMode]}
          </button>

          <button
            type="button"
            onClick={handleToggleCutaway}
            aria-pressed={isFullSkeleton}
            className="cursor-pointer whitespace-nowrap shrink-0 rounded-md border border-[#CEAA58]/35 bg-[#0E1015]/92 px-3.5 py-2 text-xs font-medium tracking-wide text-[#E6DEC8] transition-colors duration-150 hover:border-[#EBC872]/75 hover:bg-[#14171E] hover:text-[#FAF3DF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E2BE66]/60"
          >
            {isFullSkeleton
              ? 'Bridge Cutaway: Full Skeleton'
              : 'Bridge Cutaway: Semi-Open'}
          </button>
        </div>
      </div>
    </main>
  );
}
