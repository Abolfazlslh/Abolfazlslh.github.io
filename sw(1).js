/* AXIOM service worker
   1) نصب مثل برنامه و باز شدن بدون اینترنت: فایل‌های خود سایت اول از شبکه و اگر نشد از حافظه.
   2) حالت ایزوله برای Runno (فقط اگر در تنظیمات روشن باشد): سرصفحه‌های COOP/COEP را اضافه می‌کند.
   بخش دوم بر پایهٔ coi-serviceworker (Guido Zuidhof و همکاران، MIT) نوشته شده است. */
const SHELL = "axiom-shell-v1";
const FLAG_URL = "/__axiom_flags";
let coiOn = null;

async function readFlag(){
  if(coiOn !== null) return coiOn;
  try{
    const c = await caches.open(SHELL);
    const r = await c.match(FLAG_URL);
    coiOn = r ? (await r.text()) === "1" : false;
  }catch(e){ coiOn = false; }
  return coiOn;
}
async function writeFlag(v){
  coiOn = !!v;
  try{ const c = await caches.open(SHELL); await c.put(FLAG_URL, new Response(coiOn ? "1" : "0")); }catch(e){}
}

readFlag();
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("message", e => {
  const d = e.data || {};
  if(d.type === "coi"){
    e.waitUntil(writeFlag(d.value).then(() => { if(e.ports && e.ports[0]) e.ports[0].postMessage({ ok:true, coi:coiOn }); }));
  }
});

function withIsolation(response){
  if(!response || response.status === 0) return response;
  const h = new Headers(response.headers);
  h.set("Cross-Origin-Embedder-Policy", "credentialless");
  h.set("Cross-Origin-Opener-Policy", "same-origin");
  return new Response(response.body, { status:response.status, statusText:response.statusText, headers:h });
}

async function sameOrigin(req, iso){
  const c = await caches.open(SHELL);
  try{
    const res = await fetch(req, { cache:"no-cache" });
    if(res && res.ok && req.method === "GET") c.put(req, res.clone()).catch(() => {});
    return iso ? withIsolation(res) : res;
  }catch(err){
    const hit = await c.match(req, { ignoreSearch:true }) || (req.mode === "navigate" ? await c.match("./index.html") || await c.match("./") : null);
    if(hit) return iso ? withIsolation(hit) : hit;
    throw err;
  }
}

self.addEventListener("fetch", e => {
  const r = e.request;
  if(r.method !== "GET") return;
  if(r.cache === "only-if-cached" && r.mode !== "same-origin") return;
  const url = new URL(r.url);
  const own = url.origin === self.location.origin;
  // پوشهٔ برنامه‌هایی که اکس می‌سازد و فایل حافظه را دست نزن
  if(own && (url.pathname.includes("/apps/") || url.pathname.endsWith("/sw.js"))) return;
  if(own){ e.respondWith(readFlag().then(iso => sameOrigin(r, iso))); return; }
  // درخواست‌های سایت‌های دیگر فقط در حالت ایزوله دست می‌خورند
  if(coiOn === false) return;
  e.respondWith((async () => {
    if(!(await readFlag())) return fetch(r);
    const req = r.mode === "no-cors" ? new Request(r, { credentials:"omit" }) : r;
    return withIsolation(await fetch(req));
  })());
});
