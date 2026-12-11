#!/usr/bin/env bash
# tajushin のデモの E2E(Playwright)実行 CLI。
#
# このファイルは **このリポジトリ固有の設定だけ** を持ち、実体は資産側の common.sh にある
# (資産 = compose.yml / Dockerfile / Caddyfile / Caddyfile.viewer / entrypoint.sh /
# vnc-panel.js / common.sh)。
# 別の endpoint 用にもう1本作りたくなったら、このファイルを複製して E2E_ID と
# BASE_URL / TEST_DIR まわりを変えるだけでよい(資産は共有のまま)。
#
# 使い方は `./e2e/e2e-cli.sh help`。手順の詳細は e2e/README.md。
set -euo pipefail

# 資産の場所。E2E_ASSETS_DIR で上書きできる(資産を移動したとき用)。
E2E_ASSETS="$(cd "$(dirname "${BASH_SOURCE[0]}")/lib" && pwd)"
# リポジトリのルート(bind mount 元とプロジェクトディレクトリの基準になる)。
E2E_REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export E2E_ASSETS E2E_REPO_ROOT

# 想定している資産の契約(MAJOR)。**資産を入れ替えるときの安全装置**で、MAJOR が動いたら
# このファイルの作り直しが要る(変数の意味が変わる・消える・読み込み方が変わるとき)。
# common.sh が突き合わせて、違えば止める。MINOR / PATCH では動かさない。
export E2E_CLI_CONTRACT=1

# --- この CLI の identity ----------------------------------------------------
# 複数本を並走させるときは、ここが衝突しなければよい
# (compose プロジェクト名・container_name・ポート・生成物の出力先が芋づるで分かれる)。
export E2E_ID=demo
export E2E_PROJECT="tajushin-e2e-${E2E_ID}"
export E2E_NAME_PREFIX="tajushin-e2e-${E2E_ID}"
# report / ui の画面は、リポジトリに 1 つの共有 Caddy(viewer)が Host の 1 ポートに集約し、
# http://<E2E_ID>.e2e.localhost:<port>/ で開く。同じリポジトリの e2e-cli.sh は**全部その
# 1 つを経由する**ので、ここは本ごとに変えない(変えると viewer が本数ぶん立つ)。
# 既定は E2E_NAME_PREFIX から末尾の -<E2E_ID> を落とした値。命名を変えたときだけ立てる。
# export E2E_VIEWER_PREFIX=tajushin-e2e

# --- 相乗りする既存リソース --------------------------------------------------
# デモの開発サーバ(docker/e2e-app/compose.yml。E2E のために置いたもの)が作るネットワークと volume に相乗りする。
# compose のプロジェクト名は name: tajushin-e2e-app で宣言してある。
export E2E_NETWORK="${E2E_NETWORK:-tajushin-e2e-app_default}"
export E2E_NODE_MODULES_VOLUME="${E2E_NODE_MODULES_VOLUME:-tajushin-e2e-app_node_modules}"
# node_modules は volume の直下にある(サブパスを使わない)
export E2E_NODE_MODULES_SUBPATH=''
# dev 版の対象アプリが落ちていたら、これで起こす。
# 依存の入れ直しが要ると、初めては数分かかる(docker/e2e-app/README.md)。
export E2E_DEV_UP_CMD="docker compose -f '$E2E_REPO_ROOT/docker/e2e-app/compose.yml' up -d"

# --- アプリ側の構成 ----------------------------------------------------------
export E2E_SRC="$E2E_REPO_ROOT"                 # bind mount 元(絶対パス。アプリの木はリポジトリのルート)
export E2E_DEPS_DIR="$E2E_SRC/e2e"              # package.json / lock の場所
export E2E_WORKDIR=/work/e2e                    # コンテナ内の作業ディレクトリ
# 依存の volume は docker/e2e-app の node:24(glibc)で入れたもの。alpine(musl)にすると、ネイティブの依存が読めない
export E2E_NODE_IMAGE=node:24
export E2E_IMAGE_NAME=tajushin-e2e
# GitHub Pages に出すもの(配布物・デモ・ドキュメント。npm run build:site)と、LP(npm run build:lp)。写して使う例(examples/)は除く。
# LP は Pages に出さないが、Adapter をバンドルしても動くかを確かめるために作る。
# 依存の volume は開発サーバと共有で、開発サーバを最後に起こしたときの lock で入れたもの。ビルドするもの(check ならそのコミット)の
# package-lock.json と違えば、先に npm ci で入れ直す(docker/e2e-app/compose.yml と同じ写し .e2e-app-lock で見分ける)
export E2E_BUILD_CMD="sh -c 'cmp -s package-lock.json node_modules/.e2e-app-lock || { npm ci && cp package-lock.json node_modules/.e2e-app-lock; } && npm run build:site && exec npm run build:lp'"
export E2E_PREVIEW_CMD='npm run preview -- --host 0.0.0.0 --port 4173 --strictPort'
export E2E_PREVIEW_PORT=4173
export E2E_PREVIEW_HOST=preview.test
# 対象アプリが「dist を作って 1 つのコンテナで配信する」形でないとき(Laravel / Rails /
# Django のようにアプリサーバーと DB が要るもの)は 0 にする。--build と check / result が
# 入口で終了コード 2 で止まり、status から使わない volume の行が消える。
# **0 にしても上の 4 つと E2E_NODE_MODULES_VOLUME は省略できない**(compose の補間は
# profiles の絞り込みより前に走るため)。
# export E2E_BUILD_MODE=0

# --- この endpoint の URL と spec --------------------------------------------
# dev は起動中の常設スタック、build は自分で立てた使い捨ての preview を叩く
# (**dev server かどうかの軸ではない**。dev server を持たないアプリなら、常設スタックの
# URL をそのまま E2E_DEV_BASE_URL に入れればよい)。下は Vite の SPA の例。
# ドット付きホスト名なのは、Chromium が単一ラベル名を HTTPS へ強制アップグレードするため。
# dev モードも HTTPS（docker/e2e-app の Caddy が終える）。localhost ではない HTTP では secure context にならず、
# tajushin の編集画面とデモの Service Worker が動かない（docker/e2e-app/README.md）
export E2E_DEV_BASE_URL="https://app.test/"
export E2E_BUILD_BASE_URL="https://${E2E_PREVIEW_HOST}/"
# URL が *.localhost のときだけ要る(curl も Chromium も DNS を引かずにループバックへ解決するため)。
# 形式は curl の --connect-to。playwright.config.ts 側の対応は CONTRACT.md を参照。
# export E2E_CONNECT_TO="app.localhost:443:caddy:443"
export E2E_TEST_DIR=./tests
export E2E_OUTPUT_DIR=./test-results
export E2E_REPORT_DIR=./playwright-report

# check(コミットの後に裏で回す全件)がスナップショットへコピーするファイル。
# スナップショットは git worktree なので、.gitignore された build 用のファイルが入らない。
# (build が読む .gitignore 済みのファイルは無いので、使っていない)
# export E2E_CHECK_COPY=""

# shellcheck source=lib/common.sh
. "${E2E_ASSETS_DIR:-$E2E_ASSETS}/common.sh"
