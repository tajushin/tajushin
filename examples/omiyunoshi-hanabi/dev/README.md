# おみゆの市花火大会の開発環境

2 つの版（`htmx/`・`static/`）を、レンタルサーバに近い環境で動かす。Apache 2.4 ＋ PHP-FPM 8.5 は `docker/rental-server/` と同じもの。
cron の代わりに、毎分 0 秒に `tajushin.php tick` を動かすサービス（`cron.sh`）を置く。

| URL | 版 | 毎分の tick |
| --- | --- | --- |
| http://localhost:8091/ | htmx 版 | `htmx-cron` |
| http://localhost:8092/ | static 版 | `static-cron` |

## 使い方

tajushin の配布物を、それぞれの版の `public/tajushin/0.1.0/` に置いておく（Release の `tajushin-php-0.1.0.zip` の
`public/tajushin/0.1.0/` を写す。git には入れていない）。

```sh
cd examples/omiyunoshi-hanabi/dev
docker compose up -d --build
```

- **編集する人を足す。** http://localhost:8091/tajushin.php を開くと、ID とパスワードから `config.php` の `users` に足す行を作る画面が出る。
  その行を `htmx/config.php` に足す（static 版は 8092 と `static/config.php`）。足した行はコミットしない
- **初めは区画が空。** 編集画面で区画を開くと、初めの内容が保存されて公開される（htmx 版の特別なお知らせは、初めは空なので欄が出ない）
- 保存した内容・断片・出し分けの記録（`data/`）、公開する断片（`htmx/public/content/*.html`）、static 版の `public/index.html` は、
  それぞれの版のフォルダに書かれる（どれも git の管理外）
- tick のログ: `docker compose logs -f htmx-cron`（出し分け直したときだけ 1 行出る）
- 止める: `docker compose down`

## 期間の出し分けを確かめる

1. 編集画面で、おしらせの 1 件を選び、インスペクタの「表示条件」で、表示する期間の開始を今から 2〜3 分後にして保存する
2. 公開ページを開き直すと、その 1 件は出ない。公開する断片・公開ページの HTML にも入っていない（保存した断片 `data/fragments/` にはある）。
   `data/schedule.json` の `next` が、その開始の時刻になる
3. 開始の時刻を過ぎた最初の 0 秒に、tick が出し分け直す（ログに 1 行出る）。公開ページを開き直すと出る

先の日時（大会の当日など）で見るときは、tick を止めてから `--now` を付けて動かす（止めないと、次の tick で今の日時に戻る）。

```sh
docker compose stop htmx-cron
docker compose exec htmx-php php /srv/site/public/tajushin.php tick --now=2027-08-15T17:00+09:00
# 見終わったら、tick を動かし直す（起動したときの tick で、今の日時の出し分けに戻る）
docker compose start htmx-cron
```

`--now` で出し分けている間に編集画面で保存すると、その保存は今の日時で出し分ける。

## 配信するフォルダを変える

使い捨ての写しで試すときは、`HTMX_SITE`・`STATIC_SITE` にフォルダを渡す（既定は、この上の `htmx/`・`static/`）。

```sh
HTMX_SITE=/path/to/htmx STATIC_SITE=/path/to/static docker compose -p omiyu-try up -d --build
```
