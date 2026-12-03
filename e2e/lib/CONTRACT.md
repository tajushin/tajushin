# 資産の契約（e2e-cli.sh が export すべき環境変数）

`VERSION` はこの一覧が変わったときに上げる。`e2e-cli.sh` は起動時に読んで突き合わせる。

## バージョンの意味（資産を入れ替えるときに見るもの）

| 上がる桁 | 何が変わったか | 生成先でやること |
|---|---|---|
| **MAJOR** | 変数の意味が変わる・消える、`common.sh` の読み込み方が変わる | **`e2e-cli.sh` の作り直し**（下記）。資産のコピーでは済まない |
| MINOR | 変数が増えた | 資産をコピーする。**必須**が増えていれば `e2e-cli.sh` に export を足す |
| PATCH | 実装だけ | 資産をコピーする |

**MAJOR は警告ではなく停止させる。** 古い `e2e-cli.sh` は変数の意味が変わった時点で黙って
壊れるので、走らせてはいけない。`e2e-cli.sh` が `E2E_CLI_CONTRACT`（MAJOR）を export し、
`common.sh` が資産側の MAJOR と突き合わせる。**未設定は 1 とみなす**（この仕組みより前に
生成された `e2e-cli.sh` を弾かないため）。

### 作り直しが要るとき

**測り直さない。** 旧 `e2e-cli.sh` は前回の実測の結果そのものなので、値を移して書き直す。

1. 旧 `e2e-cli.sh` を読み、`E2E_ID` / `E2E_NETWORK` / `E2E_NODE_MODULES_VOLUME` /
   `E2E_SRC` / `*_BASE_URL` / `E2E_TEST_DIR` / `E2E_BUILD_MODE` / `E2E_CONNECT_TO` など、
   **値が入っている export を全部書き出す**
2. 新しい `e2e-cli.sh.template` に、その値を埋める。読み替えが要る変数は
   **「### 移行（N.x → M.x）」の節に旧→新の対応表がある**（MAJOR を上げるときは
   必ずこの節が付く）
3. **旧ファイルとの diff を見せて了承を取る**。消える行と増える行がその読み替えだけに
   なっていることを確かめる
4. 生成先の `CLAUDE.md` の節と `.worktrees/.gitignore` が、新しい契約の前提と合っているかを見る
5. 環境そのものが変わった疑いがあるときだけ、`references/step2-measure.md` で測り直す

移行の節はこの形で書く（MAJOR を上げる側の義務）。

```markdown
### 移行（1.x → 2.x）

| 旧 | 新 | 移し替え方 |
|---|---|---|
| `E2E_OLD` | `E2E_NEW` | 値をそのまま。意味は変わらない |
| `E2E_GONE` | （消えた） | 落とす。代わりに … |
```

## 必須

| 変数 | 意味 |
|---|---|
| `E2E_ID` | このスクリプト固有の識別子。`clean` の絞り込みキーにもなる |
| `E2E_PROJECT` | compose プロジェクト名。並走させるなら本ごとに変える |
| `E2E_NETWORK` | 相乗りする既存ネットワーク名（プロジェクト prefix 込みの実名） |
| `E2E_NODE_MODULES_VOLUME` | 相乗りする既存 volume 名（同上） |
| `E2E_NAME_PREFIX` | `container_name` の接頭辞。並走させるなら本ごとに変える。**末尾を `-<E2E_ID>` にすること**（`E2E_VIEWER_PREFIX` の既定がここから決まる） |
| `E2E_NODE_IMAGE` | 被テストアプリ側のイメージ（例 `node:24-alpine`） |
| `E2E_IMAGE` | Playwright 側のイメージ（`init` が build したタグ） |
| `E2E_SRC` | アプリの木の**絶対パス**（bind mount 元） |
| `E2E_WORKDIR` | コンテナ内の作業ディレクトリ（例 `/work/e2e`） |
| `E2E_BASE_URL` | Playwright の baseURL |
| `E2E_BUILD_CMD` | dist を作るコマンド（文字列。argv に分解される） |
| `E2E_PREVIEW_CMD` | dist を配信するコマンド（同上） |
| `E2E_ASSETS` | この資産ディレクトリの絶対パス |

**必須の変数は `profiles` に関係なく、compose の読み込み時に全部要る。**
補間はプロファイルの絞り込みより前に走るので、`--profile test` しか使わない構成でも
`E2E_NODE_IMAGE` / `E2E_BUILD_CMD` / `E2E_PREVIEW_CMD` / `E2E_NODE_MODULES_VOLUME` /
`E2E_ASSETS` が無いと 7 件のエラーで落ちる（実測）。**build モードを使わない構成でも、
これらに値を置くこと**（`E2E_BUILD_MODE=0` でも省略はできない）。

なお `E2E_NODE_MODULES_VOLUME` と `E2E_ASSETS` は *値* が要るだけで、**その volume が
実在する必要は無い**（`--profile test` だけなら未作成でも起動する。実測）。

## 任意（既定あり）

`E2E_PORT`(9323) / `E2E_TEST_DIR`(./tests) / `E2E_OUTPUT_DIR`(./test-results) /
`E2E_REPORT_DIR`(./playwright-report) / `E2E_PREVIEW_HOST`(preview.test) /
`E2E_PREVIEW_PORT`(4173) / `E2E_UID`(1000) / `E2E_GID`(1000) / `E2E_FILTER_LISTENING`(空) /
`E2E_CONNECT_TO`(空) / `E2E_CHECK_COPY`(空) / `E2E_BUILD_MODE`(1) /
`E2E_VIEWER_PORT`(9323) / `E2E_VIEWER_PREFIX`(`E2E_NAME_PREFIX` から末尾の `-<E2E_ID>` を
落とした値) / `E2E_VIEWER_NAME`(`<E2E_VIEWER_PREFIX>-e2e-viewer`) /
`E2E_VIEWER_IMAGE`(`caddy:2-alpine`) / `E2E_VNC`(空)

### docker のラベルの名前空間（1.5.2 で変更）

資産がコンテナに付けるラベルを `e2e-cli.ephemeral` / `e2e-cli.id` / `e2e-cli.viewer` /
`e2e-cli.viewer-conf` にした。変数は増えていない（実装だけ）ので、`e2e-cli.sh` は触らなくてよい。

- **古い資産が付けたラベルのコンテナは、新しい `clean` では消えない。** `clean` はラベルで
  絞るため。更新の前に古い資産のまま `clean --all` を流す（`references/update-assets.md` の手順）。
  流し忘れたら、`docker ps -a` で `<E2E_VIEWER_PREFIX>` の名前のコンテナを確かめて消す
- **viewer は起こし直す。** 動いている viewer には新しいラベルが無いので、`ensure_viewer` が
  古いと警告する。別の `E2E_ID` が使っていないのを確かめてから `clean --viewer`（名前で消すので、
  ラベルが変わっても消える）

### UI mode の中の noVNC のパネル（1.5.1 で追加）

`ui --vnc` の UI mode の右下に、noVNC のパネルが浮かぶ。変数は増えていない（実装だけ）ので、
`e2e-cli.sh` は触らなくてよい。1.5.0 の別タブ（`<E2E_ID>.vnc.e2e.localhost`）も残っていて、
パネルの ↗ から開ける。

- **UI mode の中のパネルは、image の中の `uiMode.html` に埋め込んである。** `Dockerfile` が
  build のときに `vnc-panel.js` を `</body>` の前へ差し込む（差し込めなければ build が止まる）。
  パネルはタイトルバーで動かし、右下の角で大きさを変え、たためる。位置と大きさはブラウザに残る。
  noVNC は `<E2E_ID>.ui.e2e.localhost/__e2e/vnc/` から引く（UI mode と同じ origin）
- **host 側の `node_modules` に playwright があると、パネルは出ない。** `npx` が bind mount の
  中の playwright-core を先に見つけ、埋め込みの無い `uiMode.html` が配信される（実測）。
  `ui --vnc` の起動時にそう警告が出るので、そのときは別のタブの noVNC を使う
- **資産を入れ替えたら、viewer を起こし直す。** `/__e2e/vnc/` の経路が `Caddyfile.viewer` に
  増えた。1.5.0 と同じく `ensure_viewer` が古いと警告する

### `ui --vnc`（1.5.0 で追加）

UI mode で選んで実行したテストを、**headed のブラウザで動かして noVNC で見る**。
`e2e-cli.sh` は触らなくてよい（`E2E_VNC` は `common.sh` が `ui --vnc` のときだけ立てる。
利用者が export するものではない）。

```
http://<E2E_ID>.ui.e2e.localhost:<port>/   UI mode（spec を選んで実行する）
http://<E2E_ID>.vnc.e2e.localhost:<port>/  noVNC（そのブラウザを見る。閲覧専用）
```


- **headed は起動時に決まる。** 1.61.1 と 1.63.0 の UI mode には「Show browser」の
  切り替えが無く、起動時の `--headed` が各実行へ引き継がれる（実測）。`--vnc` がそれを渡す
- **ディスプレイは 1 つ。** 並列で動かすと窓が重なるので、UI mode の Testing Options の
  「Single worker」を入れる
- `ui` のコンテナの中で `Xvfb :99` → `x11vnc`（127.0.0.1:5900、`-viewonly`）→
  `websockify` + noVNC（:6080）が立つ（`entrypoint.sh`）。viewer は `.ui:6080` を引く
- **資産を 1.5.0 に入れ替えたら、viewer を起こし直す。** 動いている viewer は起動時の
  `Caddyfile.viewer` を持ち続け、vnc の経路を知らない。`ensure_viewer` が古いと警告する
  （起動時の `Caddyfile.viewer` のハッシュをラベル `e2e-cli.viewer-conf` に持つ）。
  別の `E2E_ID` が使っていないのを確かめてから `clean --viewer`
- イメージに `x11vnc` / `novnc` / `websockify` が入る。`Dockerfile` がタグのハッシュに
  入っているので、入れ替えた後の最初の実行で自動で build し直される
- **同じ版で、Playwright の版を資産に持たせるのをやめた。** `init` が生成先の
  `package-lock.json` から `@playwright/test` の版を読み、`--build-arg` で base image の
  タグにする。資産を入れ替えても生成先の版はそのままで動き、上げたいときは生成先の lock を
  上げるだけでよい（タグのハッシュに lock が入っているので、次の実行で build し直される）

### 共有 viewer（1.4.0 で追加）

`report` と `ui` の画面は **Host にポートを出さない**。代わりに、**リポジトリに 1 つ**
立つ Caddy（viewer）が Host の 1 ポートに集約し、**ホスト名で行き先を分ける**。

```
http://<E2E_ID>.e2e.localhost:<port>/     直近の HTML レポート（report）
http://<E2E_ID>.ui.e2e.localhost:<port>/  UI mode（ui）
http://<E2E_ID>.vnc.e2e.localhost:<port>/ noVNC（ui --vnc。1.5.0 で追加）
```

- **ポートは覚えなくてよい。** 起点は 9323（Playwright の `show-report` / UI mode の既定）で、
  埋まっていたら 9324、9325 と上げる。実際に取れた番号は `status` と起動時のバナーに出る
- **`/etc/hosts` も DNS も要らない。** curl も Chromium も RFC 6761 で `*.localhost` を
  DNS を引かずにループバックへ解決する（実測）。ブラウザは `*.localhost` を secure context
  として扱うので、TLS 無しでも証明書の警告が出ない
- **Host のループバック（127.0.0.1）にだけ公開する（1.5.3 で変更）。** 以前は IP を付けずに
  公開していて、LAN から届いた。viewer は Host ヘッダーで行き先を選ぶだけで認証が無いので、
  届けば UI mode を操作でき、trace も読める。`*.localhost` はループバックに解決されるので、
  開き方は変わらない。1.5.2 以前の資産で起こした viewer は落とすまで前の公開のままで、
  `run` / `ui` / `report` が警告を出す。`clean --viewer` で落とせば、次の起動で 127.0.0.1 に出る
- **upstream はコンテナ名で引く。** `docker compose run` のコンテナには**サービス名の
  alias が付かない**ので（実測。`up` で立てた側には付く）、呼び出し側が
  `run --name <E2E_VIEWER_PREFIX>-<E2E_ID>.report` を付け、その名前が alias になる
- **落とすのは利用者か agent。** 同じリポジトリの別の `E2E_ID` が使っている可能性が
  あるので、`run` / `ui` / `report` の終了では落とさない。`clean` でも既定では残る
  （`e2e-cli.ephemeral` を付けていないので `clean --all` でも残る）。
  消すのは `clean --viewer`
- 設定は `Caddyfile.viewer`。**ドメインは固定で書いてある** — 環境変数にすると
  `{labels.N}` の N がラベル数に連動してずれる

### `E2E_BUILD_MODE`（1.3.0 で追加）

`0` にすると **build モード（`--build`）と `check` / `result` を使わない構成**になる。
対象アプリが「dist を作って 1 つのコンテナで配信する」形でないとき（Laravel・Rails・
Django のようにアプリサーバーと DB が要るもの）に立てる。判断は
`references/step1-target.md` の足切りで行う。

- `--build` / `check` / `result` は入口で終了コード 2 で止まる（原因の分からない
  起動失敗ではなく、理由を出して止める）
- `status` が node_modules volume の行を出さなくなる。**これが本来の目的** — 使わない
  volume の `(無い)` が赤で出ると、agent 向けの自己診断が「直せ」という誤った信号になる

### `E2E_CHECK_COPY`（1.2.0 で追加）

`check` がコミットのスナップショットへコピーするファイル。リポジトリのルートからの相対パスを
空白で区切る（空白を含むパスは書けない）。スナップショットは `git worktree` なので、
`.gitignore` されたファイルは入らない。build に要るもの（`.env.e2e` など）をここに書く。

`check` にはほかに次が要る。

- `.worktrees/.gitignore`（中身は `*` と `!.gitignore`）。スナップショットが無視されていなければ止まる
- `E2E_SRC` と `E2E_DEPS_DIR` がリポジトリの中にあること。スナップショット側へ付け替えるため
- `flock`（util-linux）。`run` / `ui` / `check` が同時に走らないよう、これでロックを取る

### `E2E_CONNECT_TO`（1.1.0 で追加）

curl の `--connect-to` と同じ `HOST1:PORT1:HOST2:PORT2`。URL のホスト名（Host / SNI）は
そのままに、接続先だけを差し替える。**`*.localhost` の URL で要る** — curl（8.22 で実測）も
Chromium も DNS を引かずにループバックへ解決するので、ネットワーク上のサービスへ届かない。
ネットワーク alias を足しても引かれない。

- `common.sh` の疎通待ち（curl）が `--connect-to` に使う
- `compose.yml` が Playwright のコンテナへ渡す。**Chromium 側は資産では面倒を見ない** —
  `playwright.config.ts` が `--host-resolver-rules=MAP HOST1 HOST2` に直して
  `launchOptions.args` へ入れること（無いとテストだけが `ERR_CONNECTION_REFUSED` で落ちる）
