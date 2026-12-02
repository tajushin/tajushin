# E2E が相乗りするデモの開発サーバ

`e2e/e2e-cli.sh` の dev モード（`run`・`ui`）がテストする、デモの開発サーバ（Vite。`npm run dev` と同じもの）をコンテナで動かす。
前に Caddy を置いて HTTPS を終え、Playwright のコンテナは同じネットワークから `https://app.test/` を開く。
ホストにはポートを出さない（ホストの `npm run dev` とは別に動く）。

ふだんは手で起こさなくてよい。`e2e/e2e-cli.sh run` が、落ちていれば起こす。

```sh
docker compose -f docker/e2e-app/compose.yml up -d          # 起こす
docker compose -f docker/e2e-app/compose.yml logs -f app    # 開発サーバのログ
docker compose -f docker/e2e-app/compose.yml down           # 止める（依存の volume は残る）
```

- **HTTPS にしているのは、ページを secure context にするため。** tajushin の編集画面は secure context でしか開かず（`mountEditor` が断る）、
  デモの画像は Service Worker（これも secure context が要る）が返す。`localhost` ではない HTTP（`http://app.test:5173/`）では、どちらも動かない。
  証明書は Caddy の内部の認証局が出し、Playwright の側で検証を飛ばす。
- **依存は volume（`tajushin-e2e-app_node_modules`）に入れる。** ホストの `node_modules` は使わない（コンテナの Linux 向けのものが要るため）。
  `package-lock.json` が変わっていれば、起こすときに `npm ci` をやり直す（初めては数分かかる）。build モード（`e2e-cli.sh run --build`・`check`）もこの volume を使う。
  開発サーバが起きるまで（`npm ci` の最中など）は、Caddy が 502 を返さずに待たせる（最大 180 秒）。
- **開発サーバは、build モードと同じ利用者で動かす**（`E2E_UID`・`E2E_GID`。`e2e-cli.sh` から起こすときはホストの `id -u`・`id -g` が渡り、手で起こすときの既定は 1000）。
  ホストの uid が 1000 でないなら、手で起こすときにも渡す（`E2E_UID=$(id -u) E2E_GID=$(id -g) docker compose … up -d --build`）。
  依存の volume は、初めて作ったときの利用者の持ち物になる。利用者を変えたら、volume を作り直す（`down -v` → `up -d --build`）。
- **`e2e-cli.sh clean` では止まらない**（別の compose のプロジェクトなので、`clean --all` でも残る）。毎回起こし直すと、次の `run` が起動を待つことになるため。止めるなら上の `down`。
- 開発サーバはファイルの変更を拾う（リポジトリを bind mount している）。`vite.config.ts` を直したら、起こし直す（`down` → `up -d`）。
