// 領域共備GO Gemini 技能站 Service Worker
// BUILD_VERSION 由 vite.config.ts 在建置時填入；每次發布 sw.js 內容都會不同，瀏覽器才會偵測到新版
const BUILD_VERSION = '__BUILD_VERSION__';
// 同網域（cagoooo.github.io）有很多工具，快取名稱一定要有本站專屬前綴，清理時只清自己的
const CACHE_PREFIX = 'domain-meeting-go-skill-';
const CACHE_NAME = CACHE_PREFIX + BUILD_VERSION;
const SCOPE = self.registration.scope;

self.addEventListener('install', () => {
  // 不自動 skipWaiting：等使用者在更新通知按「立刻更新」再換版，不打斷正在排版的老師
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data?.type === 'GET_VERSION') event.ports[0]?.postMessage({ version: BUILD_VERSION });
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE_NAME);
  try {
    // no-cache：一定向伺服器確認（沒變只回 304），避免 GitHub Pages 10 分鐘 HTTP 快取給舊檔
    const res = await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' });
    if (res && res.ok) cache.put(req.url, res.clone()).catch(() => {});
    return res;
  } catch (e) {
    return (await cache.match(req.url)) || (await cache.match(req.url, { ignoreSearch: true })) || Response.error();
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE_NAME);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && res.ok && res.type === 'basic') cache.put(req, res.clone()).catch(() => {});
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (!req.url.startsWith(SCOPE)) return; // 只管本站檔案，字型等外部資源交給瀏覽器
  if (url.pathname.endsWith('/version.json') || url.pathname.endsWith('/sw.js')) return;

  // 網頁、技能檔、SKILL.md、manifest：永遠先拿最新的
  if (req.mode === 'navigate' || /\.(html|zip|md|webmanifest)$/.test(url.pathname)) {
    event.respondWith(networkFirst(req));
    return;
  }
  // 檔名帶雜湊的 JS／CSS 與圖片：換版就換網址，用快取最快
  if (url.pathname.includes('/assets/') || /\.(png|svg|ico)$/.test(url.pathname)) {
    event.respondWith(cacheFirst(req));
  }
});
