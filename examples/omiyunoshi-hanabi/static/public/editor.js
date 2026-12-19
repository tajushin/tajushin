// editor.js — 編集画面（tajushin.php?page=<ID> が読む）。tajushin.php の API を保存先にして、tajushin の編集画面を開く。
// tajushin.php の URL は、tajushin.php が boot.api で渡す。
// tajushin-php-0.1.0.zip の editor.js を元に、区画ごとの型（site.js の areas）を使うようにし、画像の保存先を外した
// （どの区画のブロックにも画像の props が無いため）
import { mountEditor } from "tajushin/editor";
import { renderPublished } from "tajushin/renderer";
import { loadOrCreate } from "tajushin/storage";
import { areas, renderer } from "./site.js";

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

try {
  // config.php の pages の ID と、site.js の areas のキーは同じにする
  const area = Object.hasOwn(areas, boot.page) ? areas[boot.page] : null;
  if (!area) throw new Error(`ページ「${boot.page}」の型が site.js の areas にありません（config.php の pages と合わせてください）`);

  /** 保存先（StorageAdapter）。保存するときに公開ページの HTML も描いて送り、tajushin.php が断片のファイルに書き出す */
  const storage = {
    async load(id) {
      const res = await api("load", { page: id });
      if (res.status === 404) return null;
      if (!res.ok) await fail(res);
      return res.json();
    },
    async save(snapshot, baseRevision) {
      // 表示条件は評価せずに描く（条件のあるブロックは <template> に入る）。tajushin.php が、今の日時の期間で出し分けてから公開する
      const html = await renderPublished(snapshot, { registry: area.registry, renderer });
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

  await loadOrCreate(storage, boot.page, area.createFirst);
  await mountEditor({
    container: document.querySelector("#editor"),
    registry: area.registry,
    storage,
    rootId: boot.page,
    preview: { url: boot.preview },
    blockSets: [area.blockSet],
    // 表示条件の欄に端末を出さない（期間だけを選べる）。期間の出し分けは tajushin.php が済ませ、公開ページでは評価しないので、
    // 端末の条件を付けたブロックは、どの端末にも出なくなる
    devices: [],
    // 閉じたら、ページの一覧に戻る
    onClose: () => location.assign(boot.api),
  });
} catch (err) {
  document.querySelector("#editor").textContent = `編集画面を開けませんでした: ${err instanceof Error ? err.message : String(err)}`;
  throw err;
}
