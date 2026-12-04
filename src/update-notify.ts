// 新版本更新通知（prompt-to-refresh）
// 線 A：Service Worker 生命週期（新版 sw.js 安裝完成、進入等待）
// 線 B：定期讀 version.json，發現版本不同時只呼叫 reg.update()，真的有新版 SW 在等待才跳通知
// 參考 skill：pwa-cache-bust、sw-update-prompt-version-gate、vite-chunk-hash-pwa-self-heal

const SCOPE_PATH = new URL('./', location.href).pathname; // /domain-meeting-go-skill/
const isOwnReg = (r: ServiceWorkerRegistration) => new URL(r.scope).pathname === SCOPE_PATH;

let shownFor: string | null = null; // 同一頁同一版本只跳一次（關掉後不再因 focus／輪詢重跳）
let userAskedReload = false;

function askWorkerVersion(worker: ServiceWorker): Promise<string | null> {
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    const t = setTimeout(() => resolve(null), 3000);
    ch.port1.onmessage = (e) => { clearTimeout(t); resolve(e.data?.version ?? null); };
    worker.postMessage({type: 'GET_VERSION'}, [ch.port2]);
  });
}

async function fetchNotes(): Promise<string> {
  try {
    const r = await fetch(`./version.json?t=${Date.now()}`, {cache: 'no-store'});
    const d = await r.json();
    return d.notes ? `v${d.version}：${d.notes}` : `v${d.version}`;
  } catch {
    return '';
  }
}

async function offer(worker: ServiceWorker) {
  const ver = (await askWorkerVersion(worker)) ?? 'unknown';
  if (ver === __BUILD_VERSION__) return; // 版本閘門：等待中的其實是同一版，不跳
  if (shownFor === ver || document.getElementById('sw-update-toast')) return;
  shownFor = ver;
  showToast(worker, await fetchNotes());
}

function showToast(worker: ServiceWorker, notes: string) {
  const el = document.createElement('div');
  el.id = 'sw-update-toast';
  el.className = 'update-toast';
  el.setAttribute('role', 'alert');
  el.innerHTML = `
    <div class="update-toast__icon" aria-hidden="true">✨</div>
    <div class="update-toast__body">
      <strong>網站有新版本</strong>
      <span class="update-toast__notes"></span>
      <small>按「立刻更新」載入最新版。已填的文字會保留，照片需要重新放入。</small>
    </div>
    <div class="update-toast__actions">
      <button type="button" class="btn btn-primary btn-sm" data-act="reload">立刻更新</button>
      <button type="button" class="update-toast__close" data-act="later" aria-label="稍後再說">稍後</button>
    </div>`;
  (el.querySelector('.update-toast__notes') as HTMLElement).textContent = notes;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('is-in'));

  el.addEventListener('click', (e) => {
    const act = (e.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.act;
    if (act === 'later') el.remove();
    if (act === 'reload') {
      userAskedReload = true;
      (el.querySelector('[data-act="reload"]') as HTMLButtonElement).textContent = '更新中…';
      worker.postMessage({type: 'SKIP_WAITING'});
      // 保險：3 秒內沒換手就直接重新整理
      setTimeout(() => location.reload(), 3000);
    }
  });
}

export async function initUpdateNotify() {
  if (!('serviceWorker' in navigator)) return;

  // 本機開發（localhost）不使用 SW，避免和 Vite 熱更新衝突；只解除本站自己的註冊
  if (!import.meta.env.PROD || location.hostname === 'localhost') {
    const regs = await navigator.serviceWorker.getRegistrations();
    regs.filter(isOwnReg).forEach((r) => r.unregister());
    return;
  }

  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // 只有使用者按了「立刻更新」才重新整理；第一次安裝接手時不重整
    if (!userAskedReload || reloading) return;
    reloading = true;
    location.reload();
  });

  let reg: ServiceWorkerRegistration;
  try {
    reg = await navigator.serviceWorker.register('./sw.js', {updateViaCache: 'none'});
  } catch (e) {
    console.warn('[SW] 註冊失敗', e);
    return;
  }

  const watch = (w: ServiceWorker | null) => {
    if (!w) return;
    w.addEventListener('statechange', () => {
      // installed + 已有舊版控制頁面 = 這是更新，不是第一次安裝
      if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w);
    });
  };
  if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting); // 重新整理後仍要能看到通知
  watch(reg.installing);
  reg.addEventListener('updatefound', () => watch(reg.installing));

  // 線 B：讀 version.json，只觸發 reg.update()，不直接跳通知
  let checking = false;
  const check = async () => {
    if (checking || !navigator.onLine) return;
    checking = true;
    try {
      const r = await fetch(`./version.json?t=${Date.now()}`, {cache: 'no-store'});
      const d = await r.json();
      if (d.build && d.build !== __BUILD_VERSION__) await reg.update();
    } catch { /* 離線或 CDN 尚未更新時略過 */ }
    checking = false;
  };
  window.addEventListener('focus', check);
  window.addEventListener('online', check);
  window.addEventListener('pageshow', (e) => { if ((e as PageTransitionEvent).persisted) check(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  setTimeout(check, 5000);
  setInterval(check, 3 * 60 * 1000);
}
