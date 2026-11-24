// editor.js — 編集画面（tajushin.php?page=<ID> が読む）。tajushin.php の API を保存先にして、tajushin の編集画面を開く。
// tajushin.php の URL は、tajushin.php が boot.api で渡す（tajushin.php の名前を変えても、ここは直さなくてよい）
import { basicBlockSet } from "tajushin/blocks";
import { mountEditor } from "tajushin/editor";
import { renderPublished } from "tajushin/renderer";
import { loadOrCreate } from "tajushin/storage";
import { createFirstPage, registry, renderer } from "./site.js";

/** tajushin.php が渡す設定（ページの ID・プレビューの URL・画像の公開 URL・API の URL・CSRF のトークン） */
const boot = JSON.parse(document.querySelector("#tajushin-edit").textContent);
let csrf = boot.csrf;

/**
 * tajushin.php の API を呼ぶ。CSRF のトークンが古ければ（別のタブでログインし直すと変わる）、読み直して 1 回だけやり直す
 */
async function api(name, params, init = {}) {
  const url = `${boot.api}?${new URLSearchParams({ api: name, ...params })}`;
  const send = () => fetch(url, { ...init, headers: { ...init.headers, "X-CSRF-Token": csrf } });
  const res = await send();
  if (res.status !== 403 || (await errorOf(res.clone())).code !== "csrf") return res;
  const token = await fetch(`${boot.api}?api=token`);
  if (!token.ok) return res;
  csrf = (await token.json()).csrf;
  return send();
}

/** tajushin.php が断った理由（{ message, code }。code は見分け用の名前で、無いこともある） */
async function errorOf(res) {
  try {
    const body = await res.json();
    return { message: body.message ?? "", code: body.code };
  } catch {
    return { message: "" };
  }
}

/** 断られたら、その理由で例外を投げる。編集画面は、これを知らせに出す */
async function fail(res) {
  throw new Error((await errorOf(res)).message || `${boot.api} が ${res.status} を返しました`);
}

/** 保存先（StorageAdapter）。保存するときに公開ページの HTML も描いて送り、tajushin.php が断片のファイルに書き出す */
const storage = {
  async load(id) {
    const res = await api("load", { page: id });
    if (res.status === 404) return null;
    if (!res.ok) await fail(res);
    return res.json();
  },
  async save(snapshot, baseRevision) {
    // 表示条件は評価せずに描く（条件のあるブロックは <template> に入り、公開ページの page.js が評価する）
    const html = await renderPublished(snapshot, { registry, renderer });
    const res = await api(
      "save",
      { page: snapshot.id },
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ snapshot, baseRevision, html }) },
    );
    if (res.status === 409) return { ok: false, conflict: await res.json() };
    if (!res.ok) await fail(res);
    return { ok: true, revision: (await res.json()).revision };
  },
};

/** 画像の保存先（AssetDriver）。公開パスは指定でき、空欄なら中身から自動で決める。すでに別の画像がある公開パスは、tajushin.php が断る */
const assets = {
  baseUrl: boot.mediaUrl,
  naming: "either",
  async put(url, data) {
    const res = await api("asset", { url }, { method: "POST", headers: { "Content-Type": data.type }, body: data });
    if (!res.ok) await fail(res);
  },
};

try {
  await loadOrCreate(storage, boot.page, createFirstPage);
  await mountEditor({
    container: document.querySelector("#editor"),
    registry,
    storage,
    rootId: boot.page,
    preview: { url: boot.preview },
    blockSets: [basicBlockSet],
    assets,
    // 閉じたら、ページの一覧に戻る
    onClose: () => location.assign(boot.api),
  });
} catch (err) {
  document.querySelector("#editor").textContent = `編集画面を開けませんでした: ${err instanceof Error ? err.message : String(err)}`;
  throw err;
}
