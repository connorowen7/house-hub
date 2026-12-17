// Minimal service worker: lets the phone app be installed to the home screen.
// It deliberately caches nothing so new deploys appear straight away.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
