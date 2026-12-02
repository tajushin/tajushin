# E2E（Playwright）

デモのサイト（`demo/`）をブラウザで動かして確かめるテスト。Playwright は Docker の中で動き、`e2e-cli.sh` 1 本で回す。

- 触るのは `e2e-cli.sh`（このリポジトリの設定）と、`tests/`・`playwright.config.ts`。
- `lib/` は資産（setup-e2e-cli スキルが置いたもの）なので、手で直さない。資産の入れ替えも、そのスキルで行う。

## 使い方

```sh
./e2e/e2e-cli.sh init                  # Playwright のイメージを作る（初めてと、package-lock.json を変えたとき。内容が同じなら何もしない）
./e2e/e2e-cli.sh status                # 前提の状態（ネットワーク・依存の volume・イメージ・対象のアプリ・viewer）
./e2e/e2e-cli.sh run                   # dev モードで全件を流す（headless）
./e2e/e2e-cli.sh run demo              # spec を絞る
./e2e/e2e-cli.sh run -- -g '編集画面'  # -- の後ろは playwright にそのまま渡す
./e2e/e2e-cli.sh run --build           # build モード（npm run build:site の dist/ を HTTPS で配信して流す）
./e2e/e2e-cli.sh ui                    # Playwright の UI mode（http://demo.ui.e2e.localhost:9323/）
./e2e/e2e-cli.sh ui --vnc              # UI mode で動かすブラウザを、noVNC で見る（http://demo.vnc.e2e.localhost:9323/）
./e2e/e2e-cli.sh report                # 直近の HTML レポートと trace（http://demo.e2e.localhost:9323/）
./e2e/e2e-cli.sh check HEAD            # コミットのスナップショットを build モードで全件流す（コミットの後に裏で回す）
./e2e/e2e-cli.sh result HEAD           # そのコミットの check の結果（pass のときだけ終了コード 0）
./e2e/e2e-cli.sh clean                 # この CLI の使い捨てのコンテナを消す（--all・--viewer・--images もある）
./e2e/e2e-cli.sh help                  # 使い方の全部
```

- `report`・`ui` の画面は、リポジトリに 1 つの viewer が、このマシンの 127.0.0.1 にまとめて出す。ポートは 9323 から始め、埋まっていれば次の番号になる（`status` と起動時の表示に出る）。
  viewer は落ちないので、要らなくなったら `clean --viewer` で消す。
- **`ui` を起こし直したら、前のタブは閉じて、上の URL から開き直す。** 前のタブを再読み込みすると、止めたサーバに繋ぎに行って spec の一覧が空になる（壊れたように見えるが、サーバは正常）。

## 開くもの

| モード | URL（コンテナのネットワークの中） | 何を配信するか |
| --- | --- | --- |
| dev（既定） | `https://app.test/` | `docker/e2e-app/` の開発サーバ（Vite）。落ちていれば `run` が起こす。初めては依存を入れるので数分かかる |
| build（`--build`・`check`） | `https://preview.test/` | `npm run build:site` の `dist/` を `vite preview` で配信し、Caddy が HTTPS を終える |

**どちらも HTTPS にしている。** `localhost` ではない HTTP（`http://app.test:5173/`）では secure context にならず、tajushin の編集画面（`mountEditor` が断る）と、
デモの画像の Service Worker が動かない。証明書は Caddy の内部の認証局が出し、Playwright の側で検証を飛ばす（`playwright.config.ts`）。

## 気をつけること

- **初めて（clone した直後・`docker compose -f docker/e2e-app/compose.yml down -v` の後）は、`check` より先に `run` を 1 回流す。**
  `check` と `run --build` は、開発サーバの compose が作るネットワークと依存の volume を使うが、自分では作らない
  （無いと `declared as external, but could not be found` で落ちる）。`run` は、開発サーバが落ちていれば起こすので、そのときに作られる。
- **build モードは、ビルドするもの（`check` ならそのコミット）の `package-lock.json` が、依存の volume に入っているものと違えば、先に `npm ci` で入れ直す。**
  依存の volume は開発サーバと共有なので、依存を変えたコミットを `check` すると、開発サーバの依存も入れ替わる（開発サーバは次に起こすときに入れ直す）。
- **`run --build` は、作業ツリーで `npm run build:site` を流し、`dist/` を作り直す。** そのとき、写して使う例（`dist/quick-start/`・`dist/tajushin-php/`）は消える。
  `docker/rental-server/` が配信している `dist/tajushin-php/` も、保存した内容ごと消える。戻すには `node scripts/build-examples.ts`（か `npm run build`）を流し、rental-server を起こし直す（`docker compose up -d --force-recreate`）。
  `check` はコミットのスナップショットでビルドするので、作業ツリーの `dist/` には触れない。
- **`vite.config.ts` を直したら、開発サーバを起こし直す**（`docker compose -f docker/e2e-app/compose.yml down` → `up -d`）。走っているサーバは、起動したときの設定のまま。
- テストを流すと、このフォルダに `.cache/`・`.local/`・`.npm/`（コンテナの中のホーム）と `test-results/`・`playwright-report/` ができる。どれも `.gitignore` で隠してある。
- spec は `tests/` に置く。`@smoke` を付けた spec は `run -- --grep @smoke` で流せる。
