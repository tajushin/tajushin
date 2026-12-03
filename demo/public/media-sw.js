// デモ用の Service Worker。IndexedDB に入れた画像（demo/site/media.ts が保存する）を、
// 公開する URL（デモのサイトの media/ の下）で返す。実際の環境では、サーバやオブジェクトストレージが配信するので要らない
//
// DB の名前・ストア・URL の頭（サイトの media/）は media.ts と揃えること

const DB_NAME = "tajushin-demo-media";
const STORE = "files";
// このファイルはサイトの一番上にあるので、その下の media/（"/media/"。GitHub Pages では "/tajushin/media/"）
const PREFIX = new URL("media/", self.location.href).pathname;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
// 起動済みなのに任されていないページ（Shift+再読み込みなど）から頼まれたら、任せ直してもらう
self.addEventListener("message", (e) => {
  if (e.data === "claim") e.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(PREFIX)) return;
  e.respondWith(serve(url.pathname));
});

async function serve(path) {
  const blob = await read(path);
  if (!blob) return new Response("Not Found", { status: 404 });
  return new Response(blob, {
    headers: {
      "Content-Type": blob.type || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      // 画像を直接開いても、中のスクリプトは動かさない
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}

/** 開いた接続。Service Worker が止まるまで使い回す */
let db;

function openDb() {
  db ??= new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  }).catch((err) => {
    db = undefined; // 失敗を使い回さず、次は開き直す
    throw err;
  });
  return db;
}

async function read(path) {
  const get = (await openDb()).transaction(STORE).objectStore(STORE).get(path);
  return new Promise((resolve, reject) => {
    get.onsuccess = () => resolve(get.result);
    get.onerror = () => reject(get.error);
  });
}
