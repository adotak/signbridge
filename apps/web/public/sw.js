/**
 * Makes SignBridge work without internet after it has been used once.
 *
 * Fresh copies come from the network whenever it is there; the saved copy is only for when it
 * isn't. Never saved: anything from the SignBridge server, and the signers' original videos.
 */
const CACHE = "signbridge-v1";
const MODELS = "https://storage.googleapis.com/mediapipe-models/";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const ours = url.origin === self.location.origin;
  if (request.method !== "GET" || !(ours || request.url.startsWith(MODELS))) return;
  // Next.js puts a content hash in these names, so a saved copy can never be out of date.
  const unchanging = ours && url.pathname.startsWith("/_next/static/");
  event.respondWith(unchanging ? savedFirst(request) : networkFirst(request));
});

async function save(request, response) {
  if (response.status !== 200) return;
  const copy = response.clone();
  const cache = await caches.open(CACHE);
  await cache.put(request, copy).catch(() => undefined); // a full disk must not break the page
}

async function savedFirst(request) {
  const saved = await caches.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  void save(request, response);
  return response;
}

async function networkFirst(request) {
  try {
    const response = await fetch(request);
    void save(request, response);
    return response;
  } catch (error) {
    const saved =
      (await caches.match(request, { ignoreVary: true })) ??
      (request.mode === "navigate"
        ? await caches.match(new URL(request.url).pathname, {
            ignoreSearch: true,
            ignoreVary: true,
          })
        : undefined);
    if (saved) return saved;
    throw error;
  }
}
