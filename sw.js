/* Offline: App-Seite (lm-v…, wird bei jedem Update erneuert) und Töne/Bilder/Schriften (lm-media, bleibt über Updates erhalten).
   Filme werden normal geladen. Prüfbericht 24.12.: kein HTML statt Ton/Bild, Audio mit echten 206-Antworten, Zeitlimit 3 s. */
const C = "lm-v264";
const MEDIA_C = "lm-media-v1";
const CORE = ["./", "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(C).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C && k !== MEDIA_C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });

const isMedia = p => !p.includes("/videos/") && (/\/(audio|img|fonts)\//.test(p) || /\.(mp3|m4a|wav|ogg|webp|jpg|jpeg|png|svg|woff2?|ttf)$/i.test(p) || /\/(mushaf|tafsir|asbab)[^/]*\.js$/.test(p));

async function fromMedia(req, u){
  const m = await caches.open(MEDIA_C), key = u.origin + u.pathname + u.search;
  let full = await m.match(key);
  if(!full){
    const r = await fetch(key);
    if(r.status !== 200) return r;
    await m.put(key, r.clone()); full = r;
  }
  const range = req.headers.get("range");
  if(!range) return full;
  const buf = await full.clone().arrayBuffer(), mm = /bytes=(\d*)-(\d*)/.exec(range) || [];
  const s = mm[1] ? +mm[1] : 0, end = mm[2] ? Math.min(+mm[2], buf.byteLength - 1) : buf.byteLength - 1;
  return new Response(buf.slice(s, end + 1), {status: 206, headers: {
    "Content-Type": full.headers.get("Content-Type") || "application/octet-stream",
    "Content-Range": `bytes ${s}-${end}/${buf.byteLength}`, "Content-Length": String(end - s + 1), "Accept-Ranges": "bytes"}});
}

self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if(e.request.method !== "GET" || u.origin !== location.origin || u.pathname.endsWith(".mp4")) return;
  if(u.pathname.endsWith("version.json")) return;                 /* Update-Prüfung: immer direkt, nie speichern */
  if(isMedia(u.pathname)){ e.respondWith(fromMedia(e.request, u).catch(() => new Response("", {status: 504}))); return; }
  const nav = e.request.mode === "navigate";
  e.respondWith((async () => {
    const c = await caches.open(C), key = nav ? "./" : u.origin + u.pathname + u.search;
    const net = fetch(nav ? new Request(u.href, {cache: "no-cache", credentials: "same-origin"}) : e.request)
      .then(r => { if(r.status === 200) c.put(key, r.clone()); return r; });
    const cached = await c.match(key);
    if(!cached) return net.catch(() => new Response("", {status: 504}));
    /* gespeicherte Version, wenn das Netz nach 3 s noch nicht geantwortet hat oder fehlt */
    const timeout = new Promise(r => setTimeout(() => r(null), 3000));
    try{ const r = await Promise.race([net, timeout]); if(r && r.status === 200) return r; }catch(_){}
    return cached;
  })());
});

/* Gebets-Push-Nachrichten */
const safeUrl = x => { try{ const v = new URL(x || "./", self.registration.scope); return v.origin === location.origin ? v.href : "./"; }catch(_){ return "./"; } };
self.addEventListener("push", e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (_) { d = {title: "Little Muslim", body: e.data ? e.data.text() : ""}; }
  e.waitUntil(self.registration.showNotification(d.title || "Little Muslim", {body: d.body || "", tag: d.tag || "prayer", icon: "icon-192.png", badge: "icon-192.png", renotify: true, data: {url: safeUrl(d.url)}}));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = safeUrl(e.notification.data && e.notification.data.url), go = url.includes("#") ? url.split("#")[1] : "";
  e.waitUntil(self.clients.matchAll({type: "window", includeUncontrolled: true}).then(cs => { for (const c of cs) { if ("focus" in c) { if (go) c.postMessage({lmGo: go}); return c.focus(); } } return self.clients.openWindow(url); }));
});
