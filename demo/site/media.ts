import type { AssetDriver, AssetNaming } from "tajushin/storage";

// デモの画像の置き場。サーバが無いので、画像は IndexedDB に入れ、Service Worker（public/media-sw.js）が
// 公開する URL（デモのサイトの media/ の下）で返す。実際の環境では、AssetDriver の put() でサーバや
// オブジェクトストレージにアップロードし、その URL で配信する
//
// DB の名前・ストア・URL の頭（サイトの media/）は media-sw.js と揃えること

const DB_NAME = "tajushin-demo-media";
const STORE = "files";

/**
 * デモのサイトの一番上の URL（このファイル site/media.ts の 1 つ上）。デモはサイトの一番上に置くとは限らない
 * （GitHub Pages では /tajushin/ の下）ので、画像と Service Worker の URL は "/" からではなく、ここから求める。
 * バンドルするページ（LP）では、このファイルの場所がバンドルの場所に変わるので、ページの側で求めて渡す。
 * import.meta.url を変数に入れるのは、Vite が new URL(…, import.meta.url) をファイルの参照として書き換えないようにするため
 */
const here = import.meta.url;
const SITE_ROOT = new URL("../", here);

// #region mediaDriver
/**
 * IndexedDB に、公開する URL のパスをキーにして保存する AssetDriver。公開パスの決め方は、Editor を開くときに選ぶ。
 * 指定した公開パスにすでに別の画像があれば、上書きせずに断る（ほかのページの画像が入れ替わらないように）
 */
export function createMediaDriver(naming: AssetNaming, siteRoot: URL = SITE_ROOT): AssetDriver {
  return {
    // 公開する URL の頭（"/media/"。GitHub Pages では "/tajushin/media/"）
    baseUrl: new URL("media/", siteRoot).pathname,
    naming,
    async put(url, data) {
      const path = new URL(url, location.href).pathname;
      const existing = await get(path);
      // 自動の公開パスは中身から決まるので、あれば同じ中身。指定した公開パスだけ中身を比べる
      if (existing && naming !== "auto" && !(await sameBytes(existing, data))) {
        throw new Error(`${path} にはすでに別の画像があります。公開パスを変えてください`);
      }
      if (!existing) await request("readwrite", (store) => store.put(data, path));
    },
  };
}
// #endregion mediaDriver

/** 保存した画像をすべて消す（デモを初期の内容に戻すとき） */
export async function clearMedia(): Promise<void> {
  await request("readwrite", (store) => store.clear());
}

/**
 * 画像を返す Service Worker を起動し、このページを任せるまで待つ。
 * 任せる前に描くと、最初の表示で画像が出ない。Service Worker を使えない環境では何もしない
 */
export async function startMediaServer(siteRoot: URL = SITE_ROOT): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  // サイトの一番上に置くので、サイトのすべてのページ（LP も）を任される
  await navigator.serviceWorker.register(new URL("media-sw.js", siteRoot));
  if (navigator.serviceWorker.controller) return;
  const controlled = new Promise((resolve) =>
    navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }),
  );
  // 起動済みなのに任されていない（Shift+再読み込みなど）ときは、任せ直してもらう
  void navigator.serviceWorker.ready.then((registration) => registration.active?.postMessage("claim"));
  // 起動に失敗すると任されないままなので、待ちきれなければ画像なしで先に進む（ページを空のままにしない）
  const timeout = new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), MEDIA_SERVER_TIMEOUT));
  if ((await Promise.race([controlled, timeout])) === "timeout") {
    console.warn("画像を返す Service Worker に任せられませんでした。画像は表示されません");
  }
}

/** Service Worker にページを任せるまで待つ時間（ミリ秒） */
const MEDIA_SERVER_TIMEOUT = 3000;

/** 開いた接続。ページを閉じるまで使い回す */
let db: Promise<IDBDatabase> | undefined;

function openDb(): Promise<IDBDatabase> {
  db ??= new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  }).catch((err: unknown) => {
    db = undefined; // 失敗を使い回さず、次は開き直す
    throw err;
  });
  return db;
}

async function get(path: string): Promise<Blob | undefined> {
  return request("readonly", (store) => store.get(path));
}

async function request<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const tx = (await openDb()).transaction(STORE, mode);
  const req = run(tx.objectStore(STORE));
  return new Promise<T>((resolve, reject) => {
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

async function sameBytes(a: Blob, b: Blob): Promise<boolean> {
  if (a.size !== b.size || a.type !== b.type) return false;
  const [x, y] = (await Promise.all([a.arrayBuffer(), b.arrayBuffer()])).map((v) => new Uint8Array(v));
  return x!.every((v, i) => v === y![i]);
}
