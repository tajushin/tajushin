# PHP のサーバで使う（tajushin.php）

PHP が動くレンタルサーバで、静的なサイトの一部を編集できるようにする例。`tajushin.php` を 1 つ置くと、
ログインの画面・編集画面・保存の API になる。保存するときにブラウザで描いた HTML を、サーバの断片のファイル
（`content/home.html`）に書き出し、公開ページはそれを読み込むだけにする。Node も、バンドラも、データベースも要らない。

公開ページが読むのは書き出した HTML と `tajushin-client.min.js`（約 3 kB）だけで、検索エンジンにも本文がそのまま見える。

::: tip 先に動かして見る
[GitHub の Releases](https://github.com/tajushin/tajushin/releases) から `tajushin-php-<版>.zip` を落として展開する。
配布物も `public/tajushin/<版>/` に入っているので、そのまま動く（レンタルサーバにも、この中身をそのまま置く）。

```sh
php -S localhost:8000 -t tajushin-php/public
```

npm のパッケージには、この例を入れていない（配布物を公開ディレクトリに写したときに、例の `tajushin.php` まで公開されないように）。
例のソースはリポジトリの `examples/tajushin-php/` にあり、リポジトリで `npm run build` すると `dist/tajushin-php/` にも同じものができる。

`http://localhost:8000/tajushin.php` を開くと、編集する人を足す画面が出る（[編集する人を足す](#編集する人を足す)）。
:::

## 必要なもの

| もの | 内容 |
| --- | --- |
| PHP | 8.3 以上。拡張は標準のものだけを使う（mbstring・fileinfo が無くても動く） |
| 書き込めるフォルダ | 保存した内容（`data/`）・書き出す断片（`public/content/`）・画像（`public/media/`）。PHP が書き込めるようにする |
| HTTPS | パスワードと編集の内容を送るので、HTTPS で開く。`localhost` のほかで HTTP のまま開くと、画面に注意が出て、編集画面も開かない（[編集画面を開く](/guide/open-editor#editor-を開く)） |
| 配布物 | `public/tajushin/0.1.0/` に置く。Releases の zip には、もう入っている（[インストール](/guide/installation#_2-サイトに置く)） |

## 置くもの

```
config.php          設定（編集する人・編集できるページ・置き場所）。公開ディレクトリの外
data/               保存した内容（JSON）・保存の記録・ログインの失敗の記録。公開ディレクトリの外（tajushin.php が作る）
public/             公開ディレクトリ（レンタルサーバの public_html など）
  index.php         公開ページの例。書き出した断片を #content に読み込む
  tajushin.php      ログイン・編集画面・保存の API（置いた後に名前を変えてよい）
  editor.js         編集画面。tajushin.php の API を保存先にして mountEditor を開く
  site.js           ページの型（Definition）と描き方（Renderer）。編集画面とプレビューが読む
  page.js           公開ページの動き（表示条件・開閉）と、プレビューのときの Preview Agent
  tajushin-head.html  import map と tajushin.css。index.php と tajushin.php が head に入れる
  site.css          サイトの CSS
  content/          書き出した断片（tajushin.php が作る）
  media/            画像（tajushin.php が作る）
  tajushin/0.1.0/   配布物
```

保存した内容（JSON）と設定は、公開ディレクトリの外に置く。Web サーバの種類に関わらず、ブラウザから読めない。
`tajushin.php` は、自分のフォルダの 1 つ上にある `config.php` を読む（置き場所を変えたら、`tajushin.php` の `EDIT_CONFIG` を直す）。

::: details 公開ディレクトリの外に置けないとき（Apache）
`config.php` と `data/` を公開ディレクトリに置くしかないなら、それぞれの場所の `.htaccess` で読ませないようにする。
Apache の `.htaccess` が効くサーバでだけ守れる（nginx や `php -S` では読めてしまう）。

```apache
# data/.htaccess（中のファイルを、どれもブラウザから読ませない）
Require all denied
```

```apache
# config.php と同じフォルダの .htaccess
<Files "config.php">
  Require all denied
</Files>
```

`config.php` は PHP として動くので、開かれても中身は出ないが、ほかの拡張子で写したもの（`config.php.bak` など）を置かない。
:::

## 名前を変える

置いた後に、`tajushin.php` の名前を変えてよい（`kanri-7f3a.php` など）。よく知られた名前の入口を狙う、ログインの総当たりを
受けにくくしたいときに使う。`tajushin.php` は自分の URL をファイル名から作らずに要求（`SCRIPT_NAME`）から求め、フォームの送り先・
リダイレクト・API の URL（`editor.js` には `boot.api` で渡す）・Cookie のパスに使うので、ほかのファイルは直さなくてよい。

- 直すのは、公開ページの「編集」のリンク（`index.php` のヘッダー）だけ。入口を知られたくないなら、リンクを消し、
  編集する人にだけ URL を伝える。
- Cookie のパスは `tajushin.php` のあるフォルダなので、同じフォルダの中で名前を変えれば、ログインはそのまま続く。
  開いていた編集画面は、新しい名前で開き直す（古い名前の URL に保存しにいくため）。
- 名前を変えても、見つけにくくなるだけで、守りの代わりにはならない。パスワード・ログインの失敗の上限・HTTPS は、そのまま要る。

::: warning 入口の URL をほかに漏らさない
名前を変えた入口は、URL を知っている人にしか見つからない。次のところから漏れないようにする。

- **編集画面のページに、アクセス解析のタグを入れない。** `tajushin-head.html` は公開ページと編集画面（`tajushin.php` が出す
  ページ）の両方が読むので、アクセス解析のタグはそこに書かず、公開ページ（`index.php` など）に書く。編集画面に入れると、
  入口の URL がそのまま記録される。
- **ほかのページに、入口の URL を渡さない。** `tajushin.php` は `Referrer-Policy: strict-origin` を送るので、編集画面から読み込む
  プレビュー（公開ページ）の `document.referrer` には、サイトの origin（`https://example.com/`）だけが入り、公開ページの
  アクセス解析にも入口は残らない。`tajushin.php` を直すときも、URL を渡す設定（`same-origin` など）にしない。
  `no-referrer` にもしない（ログインと保存の要求の `Origin` が `null` になり、`tajushin.php` がほかのサイトからの要求として断る）。
:::

## 編集する人を足す

`config.php` の `users` に、ID とパスワードのハッシュを書く。1 人もいないうちに `tajushin.php` を開くと、ID とパスワードから
その行を作る画面が出る（その画面では保存しない）。出た行を `users` に足すと、ログインの画面になる。

```php
'users' => [
    'hanako' => '$2y$12$……',
],
```

シェルが使えるなら、`php -r 'echo password_hash("パスワード", PASSWORD_DEFAULT), "\n";'` でも作れる。
パスワードは 12 文字以上にする。編集する人を外すときは、その行を消す。

## 編集できるページを足す

`config.php` の `pages` に、ページの ID と、書き出す断片・プレビューの URL を書く。ここに無いページは、読むことも書くこともできない。

```php
'pages' => [
    'home' => [
        'label' => 'トップページ',
        'fragment' => __DIR__ . '/public/content/home.html',
        'preview' => '/index.php?tajushin=preview',
    ],
    'access' => [
        'label' => 'アクセス',
        'fragment' => __DIR__ . '/public/content/access.html',
        'preview' => '/access.php?tajushin=preview',
    ],
],
```

公開ページは、断片を読み込む場所を `#content` にし、`page.js` を読む（`index.php` と同じ形）。
`?tajushin=preview` を付けて開かれると、`page.js` が Preview Agent を起動し、編集中の内容を `#content` に描く
（[プレビューの方式: ページ全体](/preview/page)）。

<<< @/../examples/tajushin-php/public/index.php

::: warning 断片は include ではなく readfile で読む
`include` は、読み込んだファイルの中の `<?php` を PHP として動かす。断片は編集した内容から作るので、`readfile` で
そのまま出す。
:::

## 保存の流れ

1. 編集画面で「保存」を押すと、`editor.js` の Storage が、公開モードで描いた HTML（`renderPublished`）を作る。
   表示条件は評価せず、条件のあるブロックは `<template>` に入る（公開ページの `page.js` が評価する）。
2. 画像は先に `tajushin.php?api=asset` に送る。公開パスは編集する人が指定でき、空欄なら中身の SHA-256 で決まる（`naming: "either"`）。
3. ページの内容（JSON）と HTML を `tajushin.php?api=save` に送る。`tajushin.php` は、保存してある版（`revision`）と送られてきた
   `baseRevision` を比べ、違えば保存せずに、保存してある内容を返す（ほかの人が先に保存した）。
4. 合えば、断片 → JSON の順に書き、保存の記録（`data/save-log.jsonl`）に、誰がいつ保存したかを足す。

<<< @/../examples/tajushin-php/public/editor.js

<<< @/../examples/tajushin-php/public/page.js

::: details tajushin.php の全体
<<< @/../examples/tajushin-php/public/tajushin.php
:::

## 守っていること

- **ログイン。** 編集する人ごとの ID とパスワード（`password_hash` のハッシュ）。ログインするとセッションを作り直す
  （セッション固定を防ぐ）。しばらく操作しなければ、ログインし直す（`session_idle`）。同じ IP アドレスからのログインの失敗が
  続いたら、しばらく受け付けない（`login_max_failures`・`login_lock_seconds`）。
- **CSRF。** 書き換える要求（保存・画像・ログイン・ログアウト）は、セッションのトークンを確かめ、`Origin`・`Sec-Fetch-Site` で
  ほかのサイトからの要求を断る。Cookie は `SameSite=Strict`・`HttpOnly` で、HTTPS では `Secure` も付ける。
- **書き込める先。** 書き込むのは、`pages` に書いたページの JSON と断片、`media_dir` の中の画像だけ。ページの ID は英小文字・数字・
  `-` に、画像の公開パスは英数字と `.` `_` `-` の名前（`.` で始めない）と画像の拡張子に限る。
- **画像。** 中身の先頭のバイトで種類（PNG・JPEG・GIF・WebP・AVIF）を確かめ、拡張子と合わなければ断る。SVG は受け付けない。
  すでに別の画像がある公開パスには置かない（上書きしない）。自動で決めた公開パスは、中身のハッシュと合うものだけを受け付ける。
- **編集画面。** ほかのサイトの iframe に入れさせない（`X-Frame-Options`・`frame-ancestors`）。ほかのページには、編集画面の
  URL を渡さず origin だけを渡す（`Referrer-Policy: strict-origin`。[名前を変える](#名前を変える)）。

## 守っていないこと

- **送られてきた HTML は検査しない。** HTML の安全は、ブラウザの tajushin の Renderer（リッチテキストのサニタイズなど）に任せている
  （[保存するときに描く](/guide/publish#保存するときに描く)）。保存の API を呼べるのはログインした人だけなので、
  編集する人を信頼できるときだけ使う。
- **編集する人の役割は分けない。** ログインした人は、`pages` のどのページも直せる。
- **下書き・承認・版の履歴・予約公開は無い。** 保存するとすぐ公開ページに出る。前の版には戻せない（保存の記録に残るのは、
  誰がいつ保存したかだけ）。

これらが要るなら、`tajushin.php` を直して使う（ただの PHP なので、サイトに合わせて書き換えてよい）か、
内容の管理を持つ仕組み（今後、別のリポジトリの CMS で扱う予定）を使う。保存した内容は tajushin の `RootSnapshot` の JSON のままなので、
同じ形を読むものに移せる。

## tajushin の版を上げるとき

1. 新しい版の配布物を `public/tajushin/<版>/` に置き、`tajushin-head.html` の URL をそこに向け直す。
2. 同じ系列（0.1.x）の中なら、書き出してある断片はそのまま表示できる（[版と互換性](/guide/compatibility#html)）。
   壊す版（0.x では minor を上げた版）でリリースノートに書き出し直しが要るとあれば、各ページを開いて保存し直す。
3. 保存した内容の形（`format`）が変わる版では、`tajushin.php` の `SNAPSHOT_FORMAT` も直す。

編集画面とプレビューは同じ版の配布物を読む（どちらも `tajushin-head.html` を使う）ので、そろえる手間は無い。
