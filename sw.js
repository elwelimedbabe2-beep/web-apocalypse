/**
 * Offline play for the installed app. Network first, so an update is picked up
 * as soon as the device is online; the saved copy answers when it cannot.
 */
const CACHE = 'web-apocalypse-v1';

/** Everything the game needs. A unit test keeps this list complete. */
const FILES = [
  './',
  'manifest.json',
  'assets/icons/apple-touch-icon.png',
  'assets/icons/favicon.svg',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/icon-maskable-512.png',
  'css/animations.css',
  'css/components.css',
  'css/game.css',
  'css/layout.css',
  'css/main.css',
  'css/responsive.css',
  'css/themes.css',
  'js/bricks/brick-behaviors.js',
  'js/bricks/brick-board.js',
  'js/bricks/brick-factory.js',
  'js/bricks/brick-types.js',
  'js/core/app-controller.js',
  'js/core/event-manager.js',
  'js/core/game-config.js',
  'js/core/game-engine.js',
  'js/core/game-loop.js',
  'js/core/game-state.js',
  'js/entities/ball.js',
  'js/entities/brick.js',
  'js/entities/paddle.js',
  'js/entities/projectile.js',
  'js/input/keyboard-controller.js',
  'js/input/mouse-controller.js',
  'js/input/touch-controller.js',
  'js/levels/level-data.js',
  'js/localization/ar.js',
  'js/localization/en.js',
  'js/localization/fr.js',
  'js/localization/i18n.js',
  'js/main.js',
  'js/rendering/brick-painters.js',
  'js/rendering/brick-renderer.js',
  'js/rendering/effects-renderer.js',
  'js/rendering/game-renderer.js',
  'js/rendering/menu-background.js',
  'js/rendering/power-icons.js',
  'js/settings/device-detection.js',
  'js/settings/preferences-manager.js',
  'js/settings/theme-manager.js',
  'js/systems/audio-manager.js',
  'js/systems/collision-system.js',
  'js/systems/damage-system.js',
  'js/systems/effects-system.js',
  'js/systems/level-manager.js',
  'js/systems/particle-system.js',
  'js/systems/physics-system.js',
  'js/systems/power-up-system.js',
  'js/systems/scoring-system.js',
  'js/systems/sound-library.js',
  'js/ui/codex-controller.js',
  'js/ui/dialog-manager.js',
  'js/ui/game-controller.js',
  'js/ui/game-hud.js',
  'js/ui/logo.js',
  'js/ui/menu-controller.js',
  'js/ui/notification-manager.js',
  'js/ui/screen-manager.js',
  'js/ui/settings-controller.js',
  'js/utils/canvas-utils.js',
  'js/utils/math-utils.js',
  'js/utils/storage-utils.js',
];

const KNOWN = new Set(FILES.map((file) => new URL(file, self.location).href));

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE)
    .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names
      .filter((name) => name.startsWith('web-apocalypse-') && name !== CACHE)
      .map((name) => caches.delete(name))))
    .then(() => self.clients.claim()));
});

/** The cache key of a request: no query, and index.html means the folder. */
function keyOf(request) {
  const url = new URL(request.url);
  url.search = '';
  url.hash = '';
  url.pathname = url.pathname.replace(/\/index\.html$/, '/');
  return url.href;
}

async function answer(event, key) {
  const cache = await caches.open(CACHE);
  try {
    // "no-cache" asks the server whether the browser's copy is still current.
    const response = await fetch(event.request.url, { cache: 'no-cache' });
    if (!response.ok) return (await cache.match(key)) ?? response;
    event.waitUntil(cache.put(key, response.clone()).catch(() => {}));
    return response;
  } catch (error) {
    const saved = await cache.match(key);
    if (saved) return saved;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const key = keyOf(event.request);
  // Only the game's own files are touched; anything else goes to the network.
  if (event.request.method === 'GET' && KNOWN.has(key)) event.respondWith(answer(event, key));
});
