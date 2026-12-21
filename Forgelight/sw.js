// Forgelight service worker.
// 1. Adds the cross-origin isolation headers the rules engine needs, so the
//    app also works on hosts that cannot set headers (GitHub Pages).
// 2. Keeps the app shell and card images for offline play.
const VERSION = "mxxi37q9";
const SHELL = "shell-" + VERSION;
const IMAGES = "scryfall-images-v1";
const PRECACHE = ["./","assets/barlow-condensed-latin-500-normal-BgYH2mbd.woff2","assets/barlow-condensed-latin-500-normal-HIEiP5Ov.woff","assets/barlow-condensed-latin-600-normal-BFJEwTuo.woff","assets/barlow-condensed-latin-600-normal-DepVgxBB.woff2","assets/barlow-condensed-latin-700-normal-Dmwat-ge.woff","assets/barlow-condensed-latin-700-normal-v1xN8_Wq.woff2","assets/barlow-condensed-latin-ext-500-normal-B1RE8WP7.woff","assets/barlow-condensed-latin-ext-500-normal-yA5ONLQ9.woff2","assets/barlow-condensed-latin-ext-600-normal-18ESti3H.woff2","assets/barlow-condensed-latin-ext-600-normal-Clv9cIcR.woff","assets/barlow-condensed-latin-ext-700-normal-BIHFfxf0.woff","assets/barlow-condensed-latin-ext-700-normal-CwuXbfVR.woff2","assets/forge-assets_bg-DtJvPpth.wasm","assets/index-CWnpsLHs.js","assets/index-Cv6ol3NI.css","assets/inter-tight-latin-ext-wght-normal-B4u9PlvR.woff2","assets/inter-tight-latin-wght-normal-DX-nOvPD.woff2","assets/mana-Bx-kp8II.woff","assets/source-serif-4-latin-ext-wght-normal-BVZ5su8S.woff2","assets/source-serif-4-latin-wght-normal-DMe4EKeb.woff2","data/cardindex.json","data/precons.json","engine/forge-engine.worker.js","engine/forgeharness.js","icons/apple-touch-icon.png","icons/favicon-64.png","icons/icon-192.png","icons/icon-512.png","icons/maskable-512.png","index.html","licenses/NOTICE.txt","licenses/forge-wasm-AGPL.txt","manifest.webmanifest"];
const MAX_IMAGES = 1800;

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(SHELL)
      .then((c) => c.addAll(PRECACHE))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("shell-") && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function isolate(res) {
  if (!res || res.status === 0 || res.type === "opaque") return res;
  const headers = new Headers(res.headers);
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Cross-Origin-Embedder-Policy", "require-corp");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

let trimming = false;
async function trimImages() {
  if (trimming) return;
  trimming = true;
  try {
    const cache = await caches.open(IMAGES);
    const keys = await cache.keys();
    if (keys.length > MAX_IMAGES) for (const k of keys.slice(0, keys.length - MAX_IMAGES)) await cache.delete(k);
  } finally {
    trimming = false;
  }
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (url.hostname === "cards.scryfall.io") {
    e.respondWith(
      caches.open(IMAGES).then(async (cache) => {
        const hit = await cache.match(req.url);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok && res.type === "cors") {
          cache.put(req.url, res.clone());
          if (Math.random() < 0.05) trimImages();
        }
        return res;
      }),
    );
    return;
  }

  if (url.origin !== self.location.origin) return;
  // The engine files are cached by the app itself.
  if (url.pathname.includes("/engine/") && url.pathname.endsWith(".z")) {
    e.respondWith(fetch(req).then(isolate));
    return;
  }

  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) caches.open(SHELL).then((c) => c.put("./", res.clone()));
          return isolate(res);
        })
        .catch(() => caches.match("./", { ignoreSearch: true }).then((r) => isolate(r || new Response("Offline", { status: 503 })))),
    );
    return;
  }

  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return isolate(hit);
      return fetch(req).then((res) => {
        if (res.ok && url.pathname.includes("/assets/")) {
          const copy = res.clone();
          caches.open(SHELL).then((c) => c.put(req, copy));
        }
        return isolate(res);
      });
    }),
  );
});
