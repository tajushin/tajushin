# 保存先と画像

ページの内容を読み書きする保存先（Storage）と、画像の保存先・初めの内容の作り方。

## Storage を用意する

ページの内容（`RootSnapshot`）を読み書きする場所。`load` と `save` の 2 つを持つものを渡す。

```ts
interface StorageAdapter {
  /** 無ければ null */
  load(id: RootId): Promise<RootSnapshot | null>;
  /**
   * baseRevision が保存されている版と違えば保存せず、保存されている版を返す（楽観ロック）。
   * 保存できなければ（通信の失敗・ログインが切れたなど）reject する。Editor はその理由を知らせ、内容は保存していないものとして残す
   */
  save(snapshot: RootSnapshot, baseRevision: number): Promise<SaveResult>;
}
```

デモはブラウザの localStorage に保存する `createLocalStorageAdapter` を使っている（開発・デモ用）。

```ts
import { createLocalStorageAdapter } from "tajushin/storage";

const storage = createLocalStorageAdapter({ prefix: "tajushin-demo:" });
```

サーバに保存するなら、同じ形のものを書く。たとえば次のようにする（API の形は例）。

```ts
import type { StorageAdapter } from "tajushin/storage";

export const storage: StorageAdapter = {
  async load(id) {
    const res = await fetch(`/api/pages/${encodeURIComponent(id)}`);
    if (res.status === 404) return null;
    return res.json();
  },
  async save(snapshot, baseRevision) {
    const res = await fetch(`/api/pages/${encodeURIComponent(snapshot.id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "If-Match": String(baseRevision) },
      body: JSON.stringify(snapshot),
    });
    // 409 のときは、サーバにある版を返してもらう
    if (res.status === 409) return { ok: false, conflict: await res.json() };
    return { ok: true, revision: (await res.json()).revision };
  },
};
```

### 保存先を呼び出し元のフォームにする

本文と、ページの設定（URL・メタ情報など）を、管理画面の「保存する」で 1 回の API 呼び出しにまとめて送るときは、
Editor の「保存」では保存せず、本文を管理画面に返すだけにする（反映）。`mountEditor` に `saveMode: "apply"` を渡し、
Storage は呼び出し元のメモリに置く `createMemoryStorageAdapter` にする。

```ts
import { mountEditor } from "tajushin/editor";
import { createMemoryStorageAdapter, loadOrCreate } from "tajushin/storage";

// form は管理画面のフォームの値（body はページの本文。保存した RootSnapshot をそのまま入れておく）
const storage = createMemoryStorageAdapter({
  initial: form.body, // 新しいページなら null
  onSave: (snapshot) => {
    form.body = snapshot; // 受け取った RootSnapshot を、そのままフォームの値にする
    form.dirty = true; // 管理画面に「更新されています」を出す
  },
});
await loadOrCreate(storage, "body", () => registry.createNode("mysite:page")); // 新しいページなら作る

await mountEditor({
  container,
  registry,
  storage,
  rootId: "body",
  preview,
  saveMode: "apply",
});
```

- **`saveMode: "apply"` では、ボタンが「反映」になり、押した後の知らせは「反映しました（まだ保存していません）」になる。**
  閉じるときの確認も「反映して閉じる・破棄して閉じる・編集を続ける」になる。文言は `texts` で 1 つずつ変えられる
  （[保存の使い方と文言](/guide/open-editor#保存の使い方と文言)）。
- **版は Storage の中だけの数。** `createMemoryStorageAdapter` は反映するたびに版（`revision`）を 1 つ上げる。ページの版
  （管理画面の楽観ロック）とは別のもので、管理画面は気にしなくてよい。版がぶつかるかは、管理画面の保存で分かる。
  `RootSnapshot` は、`revision` も知らないキーも含めてそのまま保存し、次に開くときに `initial` に渡す。
- **反映した後の未保存は、管理画面が見る。** Editor で反映しても、管理画面で保存するまでは、どこにも保存していない。
  管理画面に「更新されています」などを出し、保存しないまま画面を離れるときは確かめる（`confirmDialog`。[確認・お知らせのダイアログ](/guide/open-editor#確認・お知らせのダイアログ)）。
- 新しいページで `loadOrCreate` を使うと、作った内容でも `onSave` が呼ばれる（本文が入ったことになる）。
- 画像（`assets`）は反映のときに置く。管理画面でページを保存しなくても、置いた画像は残る。
- `onSave` が例外を投げると（Promise を返して reject しても）、反映できなかったことになる（Editor は理由を知らせ、内容は反映していないものとして残す）。
- まだ保存していない本文も管理画面で見せるなら、`onSave` で受け取った内容を、[見るだけのプレビュー](/guide/open-editor#見るだけのプレビュー)の
  `show` に渡す。
- 管理画面の枠の中で編集するなら、見るだけのプレビューの `edit()` で開き、管理画面の「保存する」で先に `editor.save()` を待つ。
  反映していない本文も一緒に送れる（[管理画面の枠の中で編集する](/guide/open-editor#管理画面の枠の中で編集する)）。

## 画像を扱う

`kind: "image"` の props の値は、画像を**公開する URL** の文字列。画像は次の流れで保存する。

::: info 図（NOW PRINTING）
![NOW PRINTING](/figures/now-printing.svg)

入れる図: 画像を選んでから保存するまでの流れ。インスペクタで選ぶ → メモリに置き props は `blob:` の URL → 保存で公開する URL を決めて `AssetDriver.put` → props の URL を置き換えて Storage に保存。どこで止まると何が保存されないかも。
:::

1. 編集中にインスペクタで選んだ画像は、Editor がブラウザのメモリに置く。props の値には仮の URL（`blob:`）が入る。
   プレビューには中身も送るので、プレビューが別のオリジンでも映る。
2. 保存するとき、Editor はページの中で使っている画像だけについて公開する URL（`baseUrl` ＋ 公開パス）を決め、
   `AssetDriver` の `put(url, data)` を呼ぶ。
3. すべて置けたら、仮の URL を公開する URL に置き換えた内容を Storage に保存する。画像を置けなければ、内容も保存しない。

`AssetDriver` は `mountEditor` の `assets` に渡し、開いている間は変えない。保存先・公開する URL の頭・
公開パスの決め方を持つので、実際の保存処理も公開パスの決め方も、環境や開く画面ごとに差し替えられる。

```ts
interface AssetDriver {
  /** 公開する URL の頭（"/media/" や "https://cdn.example.com/img/"） */
  baseUrl: string;
  /** 公開パスの決め方。既定は "auto" */
  naming?: "auto" | "manual" | "either";
  /** data を、url で公開できるように保存する。保存できなければ reject する */
  put(url: string, data: Blob): Promise<void>;
}
```

| `naming` | 公開パス | インスペクタ |
| --- | --- | --- |
| `"auto"` | 中身の SHA-256 ＋ 拡張子（例: `/media/3a7b…e9.png`） | 公開パスの欄は出ない |
| `"manual"` | 編集する人が指定したもの（例: `/media/news/top.png`） | 公開パスの欄が出る。ファイル名を初めの値にする（英字が残らない名前では空）。空では保存できない |
| `"either"` | 指定すればそのもの、空欄なら自動 | 公開パスの欄が出る（初めは空欄） |

- 指定する公開パスは、英数字と `.` `_` `-` の名前を `/` で区切ったもの。拡張子を省くと、ファイルの種類から付ける。
- 公開パスは公開する（保存する）までに決め、保存した後は変えられない。
- 自動の公開パスは中身から決まるので、同じ URL には同じ中身しか来ない。指定した公開パスでは、
  すでに別の画像がある URL が来ることがある。上書きを許すかは `put` で決め、許さないなら reject する
  （理由がそのまま編集画面に出る）。Editor は送る前に、次の指定で保存を止める。
  - 1 回の保存の中で、中身の違う画像に同じ公開パスを指定した（中身が同じなら 1 回だけ送る）
  - ページのほかの画像（保存済み）が使っている公開パスを指定した

デモは公開パスを指定でき、空欄なら自動で決まる `"either"` で開く。画像は IndexedDB に、公開する URL のパスを
キーにして入れ、指定した公開パスにすでに別の画像があれば断る。サーバが無いので、サイトの `media/` の下の URL は
Service Worker（`demo/public/media-sw.js`）が IndexedDB から返す。

```ts
await mountEditor({
  // …
  // 2 つ目はデモのサイトの一番上の URL（画像を media/ の下で公開する）
  assets: createMediaDriver("either", siteRoot),
});
```

<<< @/../demo/site/media.ts#mediaDriver

サーバにアップロードするなら、たとえば次のようにする（API の形は例）。サーバは `url` で配信できる場所に置く。

```ts
import type { AssetDriver, AssetNaming } from "tajushin/storage";

export function createAssetDriver(naming: AssetNaming): AssetDriver {
  return {
    baseUrl: "https://cdn.example.com/img/",
    naming,
    async put(url, data) {
      const res = await fetch(`/api/assets?url=${encodeURIComponent(url)}`, { method: "PUT", body: data });
      // 409: 指定した公開パスに、すでに別の画像がある
      if (res.status === 409) throw new Error(`${url} にはすでに別の画像があります`);
      if (!res.ok) throw new Error(`画像を保存できませんでした（${res.status}）`);
    },
  };
}
```

基本ブロックセットの画像のブロックの Definition と描き方は次のとおり。編集中の仮の URL（`blob:`）も描けるよう、
`src` は `safeUrl` ではなく `safeImageUrl` に通す。

<<< @/../src/blocks/image/definition.ts

<<< @/../src/blocks/image/html.ts

::: warning SVG を受けるとき
`accept` の既定は PNG・JPEG・GIF・WebP・AVIF で、SVG は入っていない。SVG はスクリプトを持てるので、受けるなら
配信する側で、直接開かれたときにスクリプトが動かないようにする（`Content-Security-Policy` を付ける・別のドメインから配信するなど）。
:::

## 初めの内容

`mountEditor` は、Storage にその `rootId` の内容が無いと開けない。`loadOrCreate` は、保存した内容を読み、
無ければ渡した関数が返す Node で作って保存する（作る間にほかのタブなどが先に保存していたら、そちらを返す）。

```ts
import { loadOrCreate } from "tajushin/storage";

function loadRoot() {
  return loadOrCreate(storage, "home", () => {
    const page = registry.createNode("demo:page"); // 既定値で Node を作る
    page.slots!.main!.push(registry.createNode("tajushin:heading", { text: "ようこそ", level: "h1" }));
    return page;
  });
}
```

共有の部品（`kind: "shared"`）を作るときは、4 つ目の引数に `"shared"` を渡す。
