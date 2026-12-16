// Service Worker: speichert die App-Dateien, damit sie komplett offline läuft.
// Er speichert KEINE persönlichen Daten und lädt nie etwas von fremden Servern.
const VERSION = 'mg-v21';
const FILES = [
  './', 'index.html', 'notfall.html', 'app.css', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/app.js', 'js/store.js', 'js/knowledge.js', 'js/knowledge2.js', 'js/analyze.js', 'js/verified.js', 'js/anon.js', 'js/ics.js', 'js/importers.js', 'js/pdfgen.js', 'js/stick.js', 'js/about.js',
  'lib/tesseract.min.js', 'lib/worker.min.js', 'lib/tesseract-core-simd-lstm.wasm.js', 'lib/tesseract-core-lstm.wasm.js',
  'lib/pdf.min.mjs', 'lib/pdf.worker.min.mjs', 'lib/pdfjs-wasm/openjpeg.wasm', 'lib/pdfjs-wasm/jbig2.wasm', 'lib/pdfjs-wasm/qcms_bg.wasm', 'lib/jspdf.umd.min.js', 'lib/qrcode-generator.mjs', 'lib/zxing-reader.js', 'lib/zxing_reader.wasm', 'lang/deu.traineddata',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});
