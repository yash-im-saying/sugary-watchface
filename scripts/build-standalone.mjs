import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const rootDir = process.cwd();
const entryPath = path.join(rootDir, 'src/horology/standalone.ts');
const outHtmlPath = path.join(rootDir, 'public/caliber-3255-wallpaper.html');

const result = await build({
  entryPoints: [entryPath],
  bundle: true,
  write: false,
  format: 'iife',
  target: ['es2022'],
  minify: false,
  legalComments: 'none',
});

const jsBundle = result.outputFiles[0].text.replace(/<\/script>/gi, '<\\/script>');

const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Caliber 3255 Skeleton Live Wallpaper</title>
  <style>
    *, *::before, *::after {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    html, body {
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #08090B;
      user-select: none;
      -webkit-user-select: none;
    }
    #movement-canvas {
      display: block;
      width: 100vw;
      height: 100vh;
    }
    .corner-dock {
      position: fixed;
      right: 0;
      bottom: 0;
      padding: 24px 28px;
      z-index: 10;
      display: flex;
      align-items: center;
      gap: 8px;
      opacity: 0;
      transition: opacity 220ms cubic-bezier(0.16, 1, 0.3, 1);
    }
    .corner-dock:hover,
    .corner-dock:focus-within {
      opacity: 0.9;
    }
    .dock-btn {
      appearance: none;
      background: rgba(14, 16, 21, 0.9);
      color: #E6DEC8;
      border: 1px solid rgba(206, 170, 88, 0.35);
      border-radius: 6px;
      padding: 8px 14px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
      font-size: 12px;
      font-weight: 500;
      letter-spacing: 0.04em;
      cursor: pointer;
      white-space: nowrap;
      transition: border-color 160ms ease, background-color 160ms ease, color 160ms ease;
    }
    .dock-btn:hover,
    .dock-btn:focus-visible {
      border-color: rgba(235, 200, 114, 0.75);
      background: rgba(20, 23, 30, 0.96);
      color: #FAF3DF;
      outline: none;
    }
    .dock-btn:focus-visible {
      box-shadow: 0 0 0 2px rgba(226, 190, 102, 0.55);
    }
  </style>
</head>
<body>
  <canvas id="movement-canvas" aria-label="Skeletonized Caliber 3255 mechanical wristwatch movement live wallpaper"></canvas>
  <div class="corner-dock">
    <button id="lighting-toggle" class="dock-btn" type="button" data-lighting="auto">
      Lighting: Auto
    </button>
    <button id="cutaway-toggle" class="dock-btn" type="button" aria-pressed="false" data-mode="semi-open">
      Bridge Cutaway: Semi-Open
    </button>
  </div>
  <script>
${jsBundle}
  </script>
</body>
</html>
`;

fs.mkdirSync(path.dirname(outHtmlPath), { recursive: true });
fs.writeFileSync(outHtmlPath, html, 'utf8');
console.log(`Built self-contained Sucrose wallpaper: ${outHtmlPath} (${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KB)`);
