import { GameEngine } from './game/engine.js';

const canvas = document.getElementById('game-canvas');
const loadingOverlay = document.getElementById('loading-overlay');
const loadingBarFill = document.getElementById('loading-bar-fill');
const loadingStatus = document.getElementById('loading-status');

function setProgress(percent, message) {
  if (loadingBarFill) loadingBarFill.style.width = `${percent}%`;
  if (loadingStatus) loadingStatus.textContent = message;
}

async function bootstrap() {
  const engine = new GameEngine(canvas, setProgress);

  try {
    await engine.init();
    engine.start();

    // Smoothly fade out loading overlay once first frame is live
    requestAnimationFrame(() => {
      loadingOverlay?.classList.add('hidden');
    });

    // Expose engine on window for quick debugging during development
    window.__HORIZON_ENGINE__ = engine;

    // Register offline-capable mobile PWA service worker in production builds only
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  } catch (err) {
    console.error('Failed to initialize Horizon Drive prototype:', err);
    if (loadingStatus) {
      loadingStatus.textContent = `Error: ${err.message || 'Could not start 3D engine.'}`;
    }
    if (loadingBarFill) {
      loadingBarFill.style.background = '#e53935';
    }
  }
}

bootstrap();
