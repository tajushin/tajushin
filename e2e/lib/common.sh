#!/usr/bin/env bash
# E2E CLI の実体。呼び出し側(e2e-cli.sh)が必要な環境変数を export してから source する。
# プロジェクト非依存の共有資産なので、ここにリポジトリ固有の値を書かないこと。
#
# 提供するサブコマンド: init / run / ui / report / check / result / clean / status / help
# 設計の背景は CONTRACT.md と compose.yml の冒頭コメントを参照。

set -euo pipefail

CONTRACT_VERSION_REQUIRED=1.5.6

# --- 小物 --------------------------------------------------------------------
msg()  { printf '  \033[36m%s\033[0m %s\n' "→" "$*" >&2; }
warn() { printf '  \033[33m%s\033[0m %s\n' "!" "$*" >&2; }
die()  { printf '  \033[31m%s\033[0m %s\n' "✗" "$*" >&2; exit 1; }
# 呼び方の誤り。**終了コードは die (1) ではなく 2** — 1 は「テストが落ちた」なので、
# 終了コードで分岐する agent が取り違える。
usage_error() { printf '  \033[31m%s\033[0m %s\n' "✗" "$*" >&2; exit 2; }

# このファイルは利用者とチームメンバーの手元で動く。macOS 標準の bash 3.2 と BSD のコマンドで
# 動くように書く: mapfile・連想配列・${var,,} を使わない。空かもしれない配列は
# ${a[@]+"${a[@]}"} で展開する (3.2 は set -u の下で空の配列の展開を unbound variable で止める)。

# sha256 の先頭 12 桁。引数のファイルか、無ければ標準入力を読む。
# macOS には sha256sum が無い (shasum は標準で入っている)
sha12() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$@"
  else
    shasum -a 256 "$@"
  fi | cut -c1-12
}

banner() { # $1=ラベル $2=URL $3=その画面の説明 [$4 $5 $6 … 2 つ目の画面。同じ並び]
  printf '\n  \033[32m\033[1me2e ready\033[0m\n\n'
  while [ $# -ge 3 ]; do
    printf '  \033[32m➜\033[0m  \033[1m%-8s\033[0m \033[36m%s\033[0m  \033[2m(%s)\033[0m\n' \
      "$1" "$2" "$3"
    shift 3
  done
  # 画面ごとの注意(ui だけが使う)。URL と同じ場所に出さないと読まれない。
  if [ -n "${BANNER_NOTE:-}" ]; then
    printf '  \033[33m!\033[0m  %s\n' "$BANNER_NOTE"
  fi
  printf '  \033[32m➜\033[0m  \033[2mCtrl+C で終了\033[0m\n\n'
}

# 起動中の画面の URL を 1 行出す(vite の `➜  Local:` と同じ見た目)。
url_line() { # $1=ラベル $2=URL $3=用途
  # URL 側も桁を揃える(%-38s)。説明の開始位置が行ごとにずれると読みにくい。
  # 色のエスケープは書式指定の外にあるので、桁数の計算には入らない。
  printf '  \033[32m➜\033[0m  \033[1m%-9s\033[0m \033[36m%-38s\033[0m \033[2m(%s)\033[0m\n' \
    "$1" "$2" "$3"
}

# run の後に出す一覧。**この時点では report / ui のコンテナは居ない**ので、URL だけ
# 出すと踏んでも 502 になる。開くためのコマンドと組にする。
urls_after_run() { # $1=viewer のポート
  # $0 は利用者が打った綴りそのもの(./e2e/e2e-cli.sh)。BASH_SOURCE はフレームの
  # 数え方に依存して当てにならないので使わない。
  local cli="${0}"
  printf '\n'
  url_line "Report:"  "$(viewer_url report "$1")" "$(viewer_desc report) · $cli report で開く"
  url_line "UI mode:" "$(viewer_url ui "$1")"     "$(viewer_desc ui) · $cli ui で開く"
  printf '\n'
}

# --- 前提の解決 --------------------------------------------------------------
# 資産の場所。呼び出し側が焼き込んだ値を E2E_ASSETS_DIR で上書きできる。
E2E_ASSETS="${E2E_ASSETS_DIR:-${E2E_ASSETS:?E2E_ASSETS が未設定です}}"
[ -f "$E2E_ASSETS/compose.yml" ] || die "資産が見つかりません: $E2E_ASSETS/compose.yml"
export E2E_ASSETS

# 契約バージョンの突き合わせ。**見るものが 2 つある。**
#
#   1) 資産の中の整合 (VERSION と common.sh)     … 部分コピーの検出。警告
#   2) 呼び出し側との整合 (E2E_CLI_CONTRACT)     … e2e-cli.sh が古い。MAJOR 違いは致命的
#
# 1 だけでは足りない。VERSION も common.sh も assets/ にあって一緒にコピーされるので、
# **リポジトリ固有の e2e-cli.sh が古いことは 1 では絶対に分からない**(実測ではなく構造)。
if [ -f "$E2E_ASSETS/VERSION" ]; then
  actual="$(cat "$E2E_ASSETS/VERSION")"
  if [ "$actual" != "$CONTRACT_VERSION_REQUIRED" ]; then
    warn "資産の契約バージョンが違います (資産=$actual / スクリプト想定=$CONTRACT_VERSION_REQUIRED)"
    warn "$E2E_ASSETS/CONTRACT.md を確認してください。"
  fi

  # 呼び出し側が想定している契約の MAJOR。生成時に e2e-cli.sh へ焼き込む。
  # **未設定は 1 とみなす** — この仕組みより前に生成された CLI を弾かないため。
  # MAJOR が動くのは「変数の意味が変わる・消える・読み込み方が変わる」ときだけで、
  # そのとき古い e2e-cli.sh は黙って壊れる。**警告ではなく止める。**
  if [ "${E2E_CLI_CONTRACT:-1}" != "${actual%%.*}" ]; then
    die "e2e-cli.sh が資産の契約に追いついていません (e2e-cli.sh=${E2E_CLI_CONTRACT:-1} / 資産=${actual%%.*})。
     資産のコピーでは済みません。e2e-cli.sh の作り直しが要ります。
     手順は $E2E_ASSETS/CONTRACT.md の「作り直しが要るとき」。"
  fi
fi

: "${E2E_REPO_ROOT:?E2E_REPO_ROOT が未設定です}"
: "${E2E_ID:?E2E_ID が未設定です}"
: "${E2E_NAME_PREFIX:?E2E_NAME_PREFIX が未設定です}"
export E2E_UID="${E2E_UID:-$(id -u)}"
export E2E_GID="${E2E_GID:-$(id -g)}"
export E2E_PORT="${E2E_PORT:-9323}"
# build モード(と、それに乗る check / result)を使うか。対象アプリが「dist を作って 1 つの
# コンテナで配信する」形でないとき(Laravel / Rails / Django のようにアプリサーバーと DB が
# 要るもの)は 0 にする。詳細は CONTRACT.md。
export E2E_BUILD_MODE="${E2E_BUILD_MODE:-1}"

# --- 共有 viewer -------------------------------------------------------------
# report / ui の画面を Host の 1 ポートに集約する Caddy。**リポジトリに 1 つ**立て、
# 同じリポジトリの e2e-cli.sh 全部がそこを経由する(ID ごとにポートを振ると覚えられない)。
# 行き先はホスト名で分ける: <E2E_ID>.e2e.localhost / <E2E_ID>.ui.e2e.localhost。
# 詳細は Caddyfile.viewer と CONTRACT.md。
#
# prefix は upstream のコンテナ名(<prefix>-<E2E_ID>.report)を組むのに要る。E2E_NAME_PREFIX
# から末尾の -<E2E_ID> を落とした値が既定で、これがリポジトリ側の prefix になる。
export E2E_VIEWER_PREFIX="${E2E_VIEWER_PREFIX:-${E2E_NAME_PREFIX%-"$E2E_ID"}}"
export E2E_VIEWER_NAME="${E2E_VIEWER_NAME:-${E2E_VIEWER_PREFIX}-e2e-viewer}"
# Host に公開する起点のポート。埋まっていたら次の番号へ上げる。9323 は Playwright の
# show-report / UI mode の既定で、この資産の E2E_PORT(コンテナ内)と同じ番号。
export E2E_VIEWER_PORT="${E2E_VIEWER_PORT:-9323}"
export E2E_VIEWER_IMAGE="${E2E_VIEWER_IMAGE:-caddy:2-alpine}"

# docker の CLI は、どの呼び出しでもロック(fd 9)を閉じて起動する。下の「排他」を参照。
# **呼び出しごとに 9>&- を付ける形に戻さないこと。** その形では docker build・image inspect・
# port・rm -f に付け忘れが残っていた。関数にしておけば、後から足す呼び出しも漏れない。
# **本体は command ではなく env で呼ぶこと。** macOS 標準の bash 3.2 では、command で起動した
# 外部コマンドが 0 以外を返すと、呼び出し側が `|| rc=$?` や if で受けていても set -e で
# スクリプトが終わる(bash:3.2 のイメージで実測。run の失敗の後の URL の一覧が出なくなった)。
docker() { env docker "$@" 9>&-; }
compose() { docker compose --project-directory "$E2E_REPO_ROOT" -f "$E2E_ASSETS/compose.yml" "$@"; }

# --- 共有 viewer の起動 ------------------------------------------------------
# 動いていれば Host 側の公開ポートを返す。**状態ファイルは持たない** — docker に聞けば
# 分かることを二重に持つと、片方が古くなる。
# **末尾の || true を外さないこと。** set -o pipefail が効いているので、viewer が
# 居ないときの docker port の失敗がパイプライン全体の失敗になり、呼び出し側の
# 代入が set -e に拾われて status ごと落ちる(実測)。空文字が「居ない」の合図。
viewer_port() {
  docker port "$E2E_VIEWER_NAME" 80/tcp 2>/dev/null | head -1 | sed 's/.*://' || true
}

# それぞれの画面が何なのかを 1 行で言う。**バナーと run 後の一覧で同じ文言を使う**ため、
# ここ 1 か所に持つ。URL だけ出しても、どちらを開けばよいか分からない。
viewer_desc() { # $1=report|ui|vnc
  case "$1" in
    ui)  printf '%s' 'spec を選んで対話実行する' ;;
    vnc) printf '%s' 'UI mode の中のパネルと同じ画面。別タブで大きく見るとき' ;;
    *)  printf '%s' '直近の実行結果と trace を読む' ;;
  esac
}

# <E2E_ID>.e2e.localhost / <E2E_ID>.ui.e2e.localhost / <E2E_ID>.vnc.e2e.localhost の URL を組む。
viewer_url() { # $1=report|ui|vnc $2=ポート
  case "$1" in
    ui)  printf 'http://%s.ui.e2e.localhost:%s/'  "$E2E_ID" "$2" ;;
    vnc) printf 'http://%s.vnc.e2e.localhost:%s/' "$E2E_ID" "$2" ;;
    *)  printf 'http://%s.e2e.localhost:%s/'    "$E2E_ID" "$2" ;;
  esac
}

# viewer を起こして公開ポートを返す。既に動いていればそれを使う。
#
# **run / ui / report の終了では落とさない。** 同じリポジトリの別の ID が使っている
# 可能性がある。落とすのは利用者か agent で、手段は `clean --viewer`(help と status に出す)。
ensure_viewer() {
  local p err i conf have
  conf="$(sha12 "$E2E_ASSETS/Caddyfile.viewer" 2>/dev/null || true)"
  p="$(viewer_port)"
  if [ -n "$p" ]; then
    # **動いている viewer は起動時の Caddyfile.viewer のまま。** 資産を入れ替えても
    # 読み直さない(mv の rename なので bind mount は古い inode を指し続ける)。
    # 別の ID が使っているかもしれないので、ここでは落とさずに知らせるだけにする。
    have="$(docker inspect -f '{{ index .Config.Labels "e2e-cli.viewer-conf" }}' \
              "$E2E_VIEWER_NAME" 2>/dev/null || true)"
    if [ "$have" != "$conf" ]; then
      warn "viewer が古い Caddyfile.viewer で動いています。使っている人がいなければ clean --viewer で落としてください"
    fi
    # 1.5.2 以前の資産で起こした viewer は、IP を付けずに公開したまま動いている (下の -p)。
    # 資産を入れ替えても、clean --all でも落ちないので、ここで知らせる
    if docker port "$E2E_VIEWER_NAME" 80/tcp 2>/dev/null | grep -qv '^127\.0\.0\.1:'; then
      warn "viewer が 127.0.0.1 の外にも公開されています (1.5.2 以前の資産で起動したもの)。使っている人がいなければ clean --viewer で落としてください"
    fi
    printf '%s' "$p"; return 0
  fi
  # **資産の取りこぼしをここで止める。** 無いパスを -v の src に渡すと docker は
  # そこに *ディレクトリ* を作り、空ディレクトリを Caddyfile の位置にマウントして
  # しまう(資産を一部だけ入れ替えたときに起きる)。原因の分からない起動失敗になる。
  [ -f "$E2E_ASSETS/Caddyfile.viewer" ] ||
    die "資産が足りません: $E2E_ASSETS/Caddyfile.viewer (契約 1.4.0 で追加。資産を入れ替えてください)"
  # 起動に失敗した残骸があると名前の一意制約に当たるので先に落とす。
  docker rm -f "$E2E_VIEWER_NAME" >/dev/null 2>&1 || true
  for (( i = 0; i < 20; i++ )); do
    p=$(( E2E_VIEWER_PORT + i ))
    # 2>&1 >/dev/null の順序に意味がある(stderr だけを拾い、コンテナ ID は捨てる)。
    # **127.0.0.1 にだけ公開すること。** IP を付けない -p は 0.0.0.0 と [::] に出て LAN から
    # 届く。viewer は Host ヘッダーだけで行き先を選び認証も無いので、届けば UI mode を
    # 操作でき、trace (通信の中身・cookie) も読める。*.localhost はループバックに解決される
    # ので、閉じても開き方は変わらない (WSL の NAT モードでも Windows のブラウザから届く。実測)
    if err="$(docker run -d --name "$E2E_VIEWER_NAME" --network "$E2E_NETWORK" \
                -p "127.0.0.1:$p:80" \
                -e "E2E_VIEWER_PREFIX=$E2E_VIEWER_PREFIX" \
                -e "E2E_VIEWER_UPSTREAM_PORT=$E2E_PORT" \
                -l "e2e-cli.viewer=$E2E_VIEWER_PREFIX" \
                -l "e2e-cli.viewer-conf=$conf" \
                -v "$E2E_ASSETS/Caddyfile.viewer:/etc/caddy/Caddyfile:ro" \
                "$E2E_VIEWER_IMAGE" 2>&1 >/dev/null)"; then
      msg "viewer を起動しました ($E2E_VIEWER_NAME, ポート $p)"
      printf '%s' "$p"; return 0
    fi
    docker rm -f "$E2E_VIEWER_NAME" >/dev/null 2>&1 || true
    # **ポートの取り合い以外で 20 回試さない。** 設定の誤りならその場で止める。
    case "$err" in
      *"already allocated"*|*"address already in use"*|*"Address already in use"*) continue ;;
      *) die "viewer を起動できません: $err" ;;
    esac
  done
  die "viewer に割り当てられるポートがありません ($E2E_VIEWER_PORT から 20 個試しました)"
}

# viewer のラベルは ephemeral を付けない(clean --all が共有の viewer を巻き込むため)。

# --- image のタグ(内容ハッシュ) ----------------------------------------------
# Dockerfile と依存の lock が変わったらタグが変わる＝古い image を使い続けない。
image_tag() {
  local h
  # vnc-panel.js は 1.5.1 で増えた。取りこぼすと cat が落ちて原因の分からない終わり方をする。
  [ -f "$E2E_ASSETS/vnc-panel.js" ] ||
    die "資産が足りません: $E2E_ASSETS/vnc-panel.js (契約 1.5.1 で追加。資産を入れ替えてください)"
  h="$(cat "$E2E_ASSETS/Dockerfile" "$E2E_ASSETS/entrypoint.sh" "$E2E_ASSETS/vnc-panel.js" \
           "$E2E_DEPS_DIR/package.json" "$E2E_DEPS_DIR/package-lock.json" \
       | sha12)"
  printf '%s:%s' "${E2E_IMAGE_NAME:-e2e-runner}" "$h"
}

# base image の版(= Dockerfile の FROM のタグ)を、生成先の lock から決める。
# **版は資産に持たせない。** 資産に書くと、上げるたびに全部の生成先の package.json を
# 手で合わせることになり、合わせ忘れた生成先は資産を入れ替えた直後に止まる。
# lock を見るのは、image に入るのが `npm ci` の解決した版だから(package.json の
# `^1.63.0` のような範囲ではタグにならない)。ブラウザは base image 同梱なので、
# ここが食い違うとブラウザ起動に失敗する。
# lockfileVersion 2/3 は "node_modules/@playwright/test": {、1 は "@playwright/test": { の
# 直後の "version" を読む(package.json の依存欄は文字列なので `{` に当たらない)。
playwright_version() {
  local lock="$E2E_DEPS_DIR/package-lock.json" v
  [ -f "$lock" ] || die "lock がありません: $lock"
  v="$(awk '
    /^[[:space:]]*"(node_modules\/)?@playwright\/test": *\{/ { hit = 1; next }
    hit && /"version":/ { gsub(/.*"version": *"|".*/, ""); print; exit }
  ' "$lock")"
  [ -n "$v" ] || die "lock に @playwright/test がありません: $lock"
  [[ "$v" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] ||
    die "@playwright/test の版が image のタグになりません: $v ($lock)"
  printf '%s' "$v"
}

# image が最新でなければ自動で build する(AI agent が主たる利用者なので、失敗ターンを
# 返すより黙って直す方がよい。何をしたかは表示する)。
ensure_image() {
  export E2E_IMAGE; E2E_IMAGE="$(image_tag)"
  if ! docker image inspect "$E2E_IMAGE" >/dev/null 2>&1; then
    msg "E2E イメージを作成します: $E2E_IMAGE"
    do_init
  fi
}

# --- 疎通待ち ----------------------------------------------------------------
# コンテナから見た URL を、同じネットワーク上の使い捨てコンテナで叩く
# (Host から見えるとは限らないため)。
#
# E2E_CONNECT_TO(curl の --connect-to と同じ HOST1:PORT1:HOST2:PORT2)があれば、
# URL のホスト名はそのまま(Host / SNI は変えない)接続先だけを差し替える。
# *.localhost の URL で要る: curl(8.22 で実測)も Chromium も DNS を引かずに
# ループバックへ解決するので、ネットワーク上のサービスへ届かない(exit 7)。
# ネットワーク alias を足しても引かれないので、この形でしか届かない。
#
# **curl の終了コードだけで「応答あり」としないこと。** 前段のプロキシ (caddy-preview や、
# 開発サーバの前の Caddy) は、後ろがまだ起きていなくても 502 を返し、curl は 0 で終わる。
# 待たずに進むと、最初の spec が 502 で落ちる (実機利用で起きた)。-f も使わない — 4xx でも
# 失敗になり、ルートが 404 を返すアプリでいつまでも待つ。000 (繋がらない) と 5xx の間だけ待つ。
wait_http() { # $1=URL $2=秒
  local url="$1" limit="${2:-60}" i=0 code
  local -a connect=()
  if [ -n "${E2E_CONNECT_TO:-}" ]; then
    connect=(--connect-to "$E2E_CONNECT_TO")
  fi
  while [ "$i" -lt "$limit" ]; do
    code="$(docker run --rm --network "$E2E_NETWORK" curlimages/curl:latest \
              ${connect[@]+"${connect[@]}"} -s -o /dev/null -w '%{http_code}' -k --max-time 3 \
              "$url" 2>/dev/null)" || code=000
    case "$code" in
      [1-4][0-9][0-9]) return 0 ;;
    esac
    i=$((i + 1)); sleep 1
  done
  return 1
}

# --- 排他 --------------------------------------------------------------------
# テストは同時に 1 本しか走らせない。run / ui / check が同じロックを取る。
# 重なると負荷でタイムアウトが出て、壊れていないコードを直しに行くことになる。
#
# check の最中に run / ui が来たら、check を中断して先に通す。dev モードで開発する
# あいだ run を待たせないため。中断された check は、同じコミットでもう一度起動すればよい。
# run / ui 同士と check 同士は中断せずに待つ。
#
# 状態は git の共通ディレクトリの下に置く(どの worktree から呼んでも同じ場所になる)。
#   e2e-cli/<E2E_ID>/lock             flock の対象
#   e2e-cli/<E2E_ID>/holder           ロックを握っているプロセス(pid 種類 コミット 起動時刻)
#   e2e-cli/<E2E_ID>/pending          最後に依頼された check のコミット
#   e2e-cli/<E2E_ID>/results/<sha>/   status と log と生成物
#
# ロックは fd 9 で握る。docker の CLI に fd 9 を渡さないこと(docker() が閉じる。
# docker 以外の子は呼び出しに 9>&- を付ける)。この bash が先に死ぬと、残った子が
# ロックを握ったままになり、その間に始めた run / check が待たされ続ける。
state_dir() {
  local g
  g="$(git -C "$E2E_REPO_ROOT" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" || return 1
  printf '%s/e2e-cli/%s' "$g" "$E2E_ID"
}

# pid は使い回されるので、起動時刻と組にして相手を確かめてから kill する。
proc_start() { ps -o lstart= -p "$1" 2>/dev/null | awk '{$1=$1; print}'; }

lock_busy() { # $1=ロックファイル
  [ -e "$1" ] && command -v flock >/dev/null 2>&1 && ! flock -n "$1" true
}

# ロックを取る。$1=種類(run|ui|check) $2=コミット(check のときだけ)
# fd 9 を開いたまま戻り、プロセスが終わると外れる。
# flock が無い・git リポジトリでないときは check が動かないので、run / ui は排他を省く。
acquire_lock() {
  local kind="$1" sha="${2:--}" dir
  if ! command -v flock >/dev/null 2>&1 || ! dir="$(state_dir)"; then
    [ "$kind" != check ] || die "check には flock と git リポジトリが要ります"
    return 0
  fi
  mkdir -p "$dir"
  exec 9>>"$dir/lock"
  local announced='' signaled='' pid hkind hsha hstart
  while ! flock -n 9; do
    pid='' hkind='' hsha='' hstart=''
    if [ -r "$dir/holder" ]; then
      read -r pid hkind hsha hstart <"$dir/holder" || true
    fi
    if [ "$kind" != check ] && [ "$hkind" = check ] && [ "$pid" != "$signaled" ] \
       && [ -n "$hstart" ] && [ "$(proc_start "$pid")" = "$hstart" ]; then
      msg "実行中の check (${hsha:0:7}) を中断します"
      kill -TERM "$pid" 2>/dev/null || true
      signaled="$pid"
    elif [ -z "$announced" ]; then
      msg "実行中の ${hkind:-処理} が終わるのを待っています..."
      announced=1
    fi
    sleep 1
  done
  printf '%s %s %s %s\n' "$$" "$kind" "$sha" "$(proc_start "$$")" >"$dir/holder"
}

# --- サブコマンド ------------------------------------------------------------
do_init() {
  local pw; pw="$(playwright_version)"
  export E2E_IMAGE; E2E_IMAGE="$(image_tag)"
  msg "build: $E2E_IMAGE (Playwright $pw)"
  docker build -q -t "$E2E_IMAGE" -f "$E2E_ASSETS/Dockerfile" \
    --build-arg "E2E_PLAYWRIGHT_VERSION=$pw" \
    --build-context assets="$E2E_ASSETS" "$E2E_DEPS_DIR" >/dev/null
  msg "完了。"
}

do_status() {
  printf '  資産:        %s (契約 %s)\n' "$E2E_ASSETS" "$(cat "$E2E_ASSETS/VERSION" 2>/dev/null || echo '?')"
  printf '  ID:          %s\n' "$E2E_ID"
  printf '  プロジェクト: %s\n' "${E2E_PROJECT:-(未設定)}"
  printf '  ネットワーク: %s' "$E2E_NETWORK"
  docker network inspect "$E2E_NETWORK" >/dev/null 2>&1 && printf ' (あり)\n' || printf ' \033[31m(無い)\033[0m\n'
  # **build モードを使わないなら volume の行は出さない。** 使わない volume の (無い) が
  # 赤で出ると、agent 向けの自己診断が「直せ」という誤った信号になる(実測で、node_modules を
  # bind mount している構成では必ずこうなる)。
  if [ "$E2E_BUILD_MODE" != 0 ]; then
    printf '  volume:      %s' "$E2E_NODE_MODULES_VOLUME"
    docker volume inspect "$E2E_NODE_MODULES_VOLUME" >/dev/null 2>&1 && printf ' (あり)\n' || printf ' \033[31m(無い)\033[0m\n'
  fi
  local tag; tag="$(image_tag)"
  printf '  image:       %s' "$tag"
  docker image inspect "$tag" >/dev/null 2>&1 && printf ' (最新)\n' || printf ' \033[33m(未作成 → init が要る)\033[0m\n'
  printf '  対象アプリ:  %s' "$E2E_DEV_BASE_URL"
  wait_http "$E2E_DEV_BASE_URL" 1 && printf ' (応答あり)\n' || printf ' \033[33m(応答なし)\033[0m\n'
  printf '  viewer:      %s' "$E2E_VIEWER_NAME"
  local vp; vp="$(viewer_port)"
  if [ -n "$vp" ]; then
    printf ' (あり)  %s  \033[2m(%s)\033[0m\n' "$(viewer_url report "$vp")" "$(viewer_desc report)"
  else
    printf ' \033[33m(未起動 → run / ui / report が起こす)\033[0m\n'
  fi
  printf '  残存コンテナ:\n'
  docker ps -a --filter "label=e2e-cli.id=$E2E_ID" \
    --format '    {{.Names}}  {{.Status}}' | sed '/^$/d' || true
}

# build 版のスタックを起こす(依存順は compose ではなくここが持つ)。
up_build_stack() {
  msg "dist をビルドしています..."
  compose --profile build run --rm app-build
  msg "preview を起動しています..."
  compose --profile build up -d preview caddy-preview
  wait_http "$E2E_BUILD_BASE_URL" 90 || die "preview が応答しません: $E2E_BUILD_BASE_URL"
}

# dev 版の対象アプリを確かめる(無ければ呼び出し側が渡したコマンドで起こす)。
ensure_dev_app() {
  wait_http "$E2E_DEV_BASE_URL" 2 && return 0
  if [ -n "${E2E_DEV_UP_CMD:-}" ]; then
    msg "対象アプリが起動していないので起動します..."
    ( eval "$E2E_DEV_UP_CMD" ) >&2 9>&-
    wait_http "$E2E_DEV_BASE_URL" 90 && return 0
  fi
  die "対象アプリが応答しません: $E2E_DEV_BASE_URL"
}

# run / ui / report の共通の下ごしらえ。$1=モード(dev|build)
prepare() {
  ensure_image
  if [ "$1" = build ]; then
    export E2E_BASE_URL="$E2E_BUILD_BASE_URL"
    [ -n "${NO_DEPS:-}" ] || up_build_stack
  else
    export E2E_BASE_URL="$E2E_DEV_BASE_URL"
    ensure_dev_app
  fi
}

# --- check: コミットの後に裏で回す全件 ----------------------------------------
# 作業ツリーではなく、そのコミットのスナップショット(.worktrees/e2e-<E2E_ID>/)を
# build モードでテストする。作業ツリーを bind mount したまま裏で回すと、検査の最中の
# 編集が混ざり、コミットとは別のものをテストしてしまう。
# dev モードでは回さない。dev サーバーは作業ツリーを配信していて、スナップショットに
# 向けられない。
#
# 結果と終了コード:
#   pass 0 / fail 1 / skipped 3 / cancelled 4
#   skipped    ロックを待つ間に、より新しいコミットの check が依頼された
#   cancelled  run / ui に中断された

# $1=絶対パス → E2E_REPO_ROOT からの相対(先頭の / 付き。ルートそのものなら空)
repo_rel() {
  case "$1" in
    "$E2E_REPO_ROOT")   printf '' ;;
    "$E2E_REPO_ROOT"/*) printf '%s' "${1#"$E2E_REPO_ROOT"}" ;;
    *) return 1 ;;
  esac
}

# 裏で起動して wait で待つ。前景で待つと、bash は子が終わるまで trap を実行しないので、
# 中断が効くまで全件の残り時間がかかる。
# set -m で子を別のプロセスグループにし、中断のときに docker の CLI ごと止める。
# 終了コードは STEP_RC に入れ、関数は常に 0 を返す。`bg_step ... || rc=$?` と受けると、
# 裏のサブシェルで set -e が効かなくなる(実測)。
bg_step() {
  set -m
  "$@" >>"$CHECK_LOG" 2>&1 9>&- &
  STEP_PID=$!
  set +m
  STEP_RC=0
  wait "$STEP_PID" || STEP_RC=$?
  STEP_PID=''
}

remove_snapshot() {
  if [ -e "$CHECK_SNAP" ]; then
    git -C "$E2E_REPO_ROOT" worktree remove --force "$CHECK_SNAP" >/dev/null 2>&1 ||
      rm -rf "$CHECK_SNAP" || warn "スナップショットを消せませんでした: $CHECK_SNAP"
  fi
  git -C "$E2E_REPO_ROOT" worktree prune 2>/dev/null || true
}

# 生成物をスナップショットから run ディレクトリへ移す(スナップショットは消すため)。
# compose.yml は E2E_SRC を /work に mount するので、作業ディレクトリは host 側で
# E2E_SRC に E2E_WORKDIR の /work より後ろを足した場所になる。
collect_outputs() {
  local wd="$E2E_SRC${E2E_WORKDIR#/work}" d
  for d in "${E2E_OUTPUT_DIR:-./test-results}" "${E2E_REPORT_DIR:-./playwright-report}"; do
    case "$d" in /*) continue ;; esac
    if [ -e "$wd/$d" ]; then
      mv "$wd/$d" "$CHECK_DIR/run/"
    fi
  done
}

# 結果を results/<sha>/ に置く。$1=sha $2=結果 $3=今回の run ディレクトリ(無ければ空)
# skipped / cancelled は、同じコミットの pass / fail を上書きしない。
record_result() {
  local d="$CHECK_DIR/results/$1" prev=''
  if [ -r "$d/status" ]; then prev="$(cat "$d/status")"; fi
  case "$2:$prev" in
    skipped:pass|skipped:fail|cancelled:pass|cancelled:fail) return 0 ;;
  esac
  rm -rf "$d"
  mkdir -p "$CHECK_DIR/results"
  if [ -n "$3" ] && [ -d "$3" ]; then mv "$3" "$d"; else mkdir -p "$d"; fi
  printf '%s\n' "$2" >"$d/status"
}

check_cancel() { CHECK_STATUS=cancelled; exit 4; }

check_finish() {
  local rc=$? svc ids d
  trap '' INT TERM
  if [ -n "${STEP_PID:-}" ]; then
    kill -TERM -- "-$STEP_PID" 2>/dev/null || true
    wait "$STEP_PID" 2>/dev/null || true
  fi
  # 恒常サービスと、同じ ID の report を巻き込まないよう、check が使うサービスだけを消す。
  for svc in test app-build preview caddy-preview; do
    ids="$(docker ps -aq --filter "label=e2e-cli.id=$E2E_ID" \
             --filter "label=com.docker.compose.service=$svc" 2>/dev/null || true)"
    if [ -n "$ids" ]; then
      # shellcheck disable=SC2086  # ID の空白区切りをそのまま複数引数として渡したい。
      docker rm -f $ids >/dev/null 2>&1 || true
    fi
  done
  remove_snapshot
  record_result "$CHECK_SHA" "$CHECK_STATUS" "$CHECK_DIR/run"
  d="$CHECK_DIR/results/$CHECK_SHA"
  printf '結果: %s %s\n' "$CHECK_STATUS" "${CHECK_SHA:0:7}"
  case "$CHECK_STATUS" in
    pass) printf 'ログ: %s\n' "$d/log" ;;
    fail)
      printf 'ログ: %s\n' "$d/log"
      if [ -r "$d/log" ]; then tail -n 40 "$d/log"; fi
      ;;
    cancelled) printf 'run / ui に譲って中断しました。それが終わったら check をもう一度起動してください。\n' ;;
  esac
  exit "$rc"
}

do_check() { # $1=コミット
  local rev="$1" sha rel_src rel_deps p
  local -a copy=()
  case "$E2E_ID" in */*|.*) die "E2E_ID に / と先頭の . は使えません: $E2E_ID" ;; esac
  sha="$(git -C "$E2E_REPO_ROOT" rev-parse --verify --quiet "$rev^{commit}")" || die "コミットが見つかりません: $rev"
  CHECK_DIR="$(state_dir)" || die "git リポジトリではないため check を実行できません"
  CHECK_SNAP="$E2E_REPO_ROOT/.worktrees/e2e-$E2E_ID"
  git -C "$E2E_REPO_ROOT" check-ignore -q "$CHECK_SNAP" ||
    die ".worktrees/e2e-$E2E_ID が git に無視されていません。.worktrees/.gitignore に '*' と '!.gitignore' を書いてください"
  rel_src="$(repo_rel "$E2E_SRC")" || die "E2E_SRC がリポジトリの外にあります: $E2E_SRC"
  rel_deps="$(repo_rel "${E2E_DEPS_DIR:?E2E_DEPS_DIR が未設定です}")" || die "E2E_DEPS_DIR がリポジトリの外にあります: $E2E_DEPS_DIR"

  mkdir -p "$CHECK_DIR"
  printf '%s\n' "$sha" >"$CHECK_DIR/pending"
  acquire_lock check "$sha"
  CHECK_SHA="$sha"
  if [ "$(cat "$CHECK_DIR/pending")" != "$sha" ]; then
    record_result "$sha" skipped ''
    printf '結果: skipped %s (より新しいコミット %s の check に譲りました)\n' \
      "${sha:0:7}" "$(cut -c1-7 "$CHECK_DIR/pending")"
    exit 3
  fi

  CHECK_STATUS=fail
  rm -rf "$CHECK_DIR/run"
  mkdir -p "$CHECK_DIR/run"
  CHECK_LOG="$CHECK_DIR/run/log"
  STEP_PID=''
  trap check_cancel INT TERM
  trap check_finish EXIT
  msg "check ${sha:0:7} を始めます (build モード)"

  remove_snapshot
  git -C "$E2E_REPO_ROOT" worktree add --detach --quiet "$CHECK_SNAP" "$sha" >>"$CHECK_LOG" 2>&1 ||
    die "スナップショットを作れませんでした"
  read -r -a copy <<<"${E2E_CHECK_COPY:-}"
  for p in ${copy[@]+"${copy[@]}"}; do
    case "$p" in /*|..|../*|*/..|*/../*) die "E2E_CHECK_COPY はリポジトリのルートからの相対パスで書いてください: $p" ;; esac
    [ -e "$E2E_REPO_ROOT/$p" ] || die "E2E_CHECK_COPY のファイルがありません: $p"
    mkdir -p "$(dirname "$CHECK_SNAP/$p")"
    cp -a "$E2E_REPO_ROOT/$p" "$CHECK_SNAP/$p"
  done
  export E2E_SRC="$CHECK_SNAP$rel_src" E2E_DEPS_DIR="$CHECK_SNAP$rel_deps"
  export E2E_BASE_URL="$E2E_BUILD_BASE_URL"
  export E2E_IMAGE; E2E_IMAGE="$(image_tag)"

  bg_step ensure_image
  [ "$STEP_RC" -eq 0 ] || die "E2E イメージを作れませんでした"
  msg "dist をビルドして preview を起動しています..."
  bg_step up_build_stack
  [ "$STEP_RC" -eq 0 ] || die "build 版のスタックを起こせませんでした"
  msg "テストを実行しています..."
  bg_step compose --profile test run --rm test npx playwright test
  if [ "$STEP_RC" -eq 0 ]; then CHECK_STATUS=pass; fi
  collect_outputs
  if [ "$CHECK_STATUS" = pass ]; then exit 0; fi
  exit 1
}

do_result() { # $1=コミット
  local rev="$1" sha dir st=none pid hkind hsha hstart
  sha="$(git -C "$E2E_REPO_ROOT" rev-parse --verify --quiet "$rev^{commit}")" || die "コミットが見つかりません: $rev"
  dir="$(state_dir)" || die "git リポジトリではないため結果がありません"
  if lock_busy "$dir/lock" && [ -r "$dir/holder" ]; then
    read -r pid hkind hsha hstart <"$dir/holder" || true
    if [ "${hkind:-}" = check ] && [ "${hsha:-}" = "$sha" ]; then st=running; fi
  fi
  if [ "$st" = none ] && [ -r "$dir/results/$sha/status" ]; then
    st="$(cat "$dir/results/$sha/status")"
  fi
  printf '%s %s\n' "$st" "${sha:0:7}"
  if [ "$st" != running ] && [ -r "$dir/results/$sha/log" ]; then
    printf 'ログ: %s\n' "$dir/results/$sha/log"
  fi
  [ "$st" = pass ] || exit 1
}

do_clean() {
  local sdir l
  # 実行中に消すと、その run / ui / check のコンテナを抜き取ってしまう。
  if sdir="$(state_dir)"; then
    local -a locks=("$sdir/lock")
    if [ -n "${CLEAN_ALL:-}" ]; then locks=("${sdir%/*}"/*/lock); fi
    for l in "${locks[@]}"; do
      if lock_busy "$l"; then
        die "実行中の run / ui / check があるので消しません (ID: $(basename "$(dirname "$l")"))。終わってから実行してください"
      fi
    done
  fi
  local filter=(--filter "label=e2e-cli.id=$E2E_ID")
  [ -n "${CLEAN_ALL:-}" ] && filter=(--filter "label=e2e-cli.ephemeral=true")
  local ids; ids="$(docker ps -aq "${filter[@]}")"
  if [ -n "$ids" ]; then
    # shellcheck disable=SC2086  # ID の空白区切りをそのまま複数引数として渡したい。
    docker rm -f $ids >/dev/null
    msg "使い捨てコンテナを削除しました。"
  else
    msg "削除するコンテナはありません。"
  fi
  # **viewer は既定で消さない。** 同じリポジトリの別の ID が使っている可能性があるため、
  # ephemeral ラベルも付けていない(clean --all でも残る)。消すのは明示のときだけ。
  if [ -n "${CLEAN_VIEWER:-}" ]; then
    if docker rm -f "$E2E_VIEWER_NAME" >/dev/null 2>&1; then
      msg "viewer を削除しました ($E2E_VIEWER_NAME)。"
    else
      msg "viewer は動いていません。"
    fi
  fi
  if [ -n "${CLEAN_IMAGES:-}" ]; then
    local keep; keep="$(image_tag)"
    # 空なら呼ばないことを、ここで決める。xargs は使わない — docker() は関数なので
    # xargs からは呼べず、素の docker が fd 9 を持ったまま動く (xargs -r も GNU のもの)
    local old
    old="$(docker images --format '{{.Repository}}:{{.Tag}}' \
      | grep "^${E2E_IMAGE_NAME:-e2e-runner}:" | grep -v "^${keep}$" || true)"
    if [ -n "$old" ]; then
      # shellcheck disable=SC2086  # image 名の改行区切りをそのまま複数引数として渡したい。
      docker rmi $old >/dev/null 2>&1 || true
    fi
    msg "古い image を削除しました。"
  fi
}

usage() {
  cat >&2 <<USAGE
使い方: $(basename "${BASH_SOURCE[1]:-e2e-cli.sh}") <コマンド> [オプション] [-- playwright の引数...]

コマンド:
  init      E2E イメージを作成する(冪等。内容が変わっていなければ何もしない)
  run       テストを headless で実行する(既定: dev モード)
  ui        Playwright UI mode を起動する(http://$E2E_ID.ui.e2e.localhost:<viewer>/)
            --vnc を付けると、実行中の headed のブラウザを noVNC で見られる
            (http://$E2E_ID.vnc.e2e.localhost:<viewer>/)
  report    直近の HTML レポート / Trace を表示する(http://$E2E_ID.e2e.localhost:<viewer>/)
  check     コミットのスナップショットを build モードで全件テストする(既定 HEAD)
            コミットの後に裏で回す。run / ui が来ると中断する
  result    コミットの check の結果を表示する(既定 HEAD。pass のときだけ終了コード 0)
            check / result / --build は E2E_BUILD_MODE=0 のとき使えない
  clean     使い捨てコンテナを削除する(既定はこの CLI の分だけ。viewer は残る)
  status    前提の状態を表示する(agent の自己診断用)
  help      このヘルプ

オプション:
  --build          build+preview 版(HTTPS)で実行する
  --dev            dev 版で実行する(既定)
  --no-deps        build 版で依存の再ビルド・起動を省略する
  --port <n>       viewer が Host に公開する起点のポート(既定 ${E2E_VIEWER_PORT}。
                   埋まっていたら次の番号へ上げる)
  --all            clean: この CLI 以外の E2E コンテナも削除する
  --viewer         clean: 共有 viewer も削除する(リポジトリ全体に効く)
  --images         clean: 古い image も削除する
  --vnc            ui: テストを headed で動かし、その画面を noVNC で見せる(閲覧専用)。
                   headed かどうかは起動時に決まり、途中で切り替えられない

viewer:
  report / ui の画面は、リポジトリに 1 つの共有 Caddy(${E2E_VIEWER_NAME})が
  Host の 1 ポートに集約する。行き先はホスト名で分かれるので、複数の e2e-cli.sh の
  report を同時に開ける。*.localhost は DNS も /etc/hosts も要らない。
  **落ちないので、要らなくなったら clean --viewer で消すこと。**

例:
  ./e2e-cli.sh run member-payment --reporter=list
  ./e2e-cli.sh run --build -- -g '決済開始APIの入力に'
  ./e2e-cli.sh ui --vnc
  ./e2e-cli.sh check HEAD
USAGE
}

main() {
  local cmd="${1:-help}"; shift || true
  local mode=dev mode_flag='' vport='' vnc=''; local -a passthru=()

  # 自分の知っているオプションだけを剥がし、残りは順序を保って playwright へ渡す。
  # `-g 'パターン'` のように値を伴う未知オプションがあるので、単純な打ち切りにはしない。
  while [ $# -gt 0 ]; do
    case "$1" in
      --build)   mode=build; mode_flag=1; shift ;;
      --dev)     mode=dev; mode_flag=1; shift ;;
      --no-deps) NO_DEPS=1; shift ;;
      --all)     CLEAN_ALL=1; shift ;;
      --viewer)  CLEAN_VIEWER=1; shift ;;
      --images)  CLEAN_IMAGES=1; shift ;;
      --vnc)     vnc=1; shift ;;
      # **--port が指すのは viewer の Host 側。** コンテナ内の E2E_PORT は viewer が
      # upstream として使うので、利用者が動かす必要はない。
      # 値が無いと set -u の下で $2 が unbound variable になり、何が悪いのか出ない。
      --port)    [ $# -ge 2 ] || usage_error "--port に番号を渡してください"
                 E2E_VIEWER_PORT="$2"; shift 2 ;;
      --port=*)  E2E_VIEWER_PORT="${1#--port=}"; shift ;;
      --)        shift; passthru+=("$@"); break ;;
      *)         passthru+=("$1"); shift ;;
    esac
  done
  [[ $E2E_VIEWER_PORT =~ ^[0-9]+$ ]] || usage_error "--port に番号を渡してください: $E2E_VIEWER_PORT"
  export E2E_PORT E2E_VIEWER_PORT

  # **build モードを使わない構成では、入口で止める。** 止めないと --build は preview の
  # 起動失敗、check は「build 版のスタックを起こせませんでした」という原因の分からない
  # 形で落ちる(実測)。**終了コードは die (1) ではなく 2** — 1 は「テストが落ちた」なので、
  # 終了コードで分岐する agent が取り違える。
  if [ "$E2E_BUILD_MODE" = 0 ] &&
     { [ "$mode" = build ] || [ "$cmd" = check ] || [ "$cmd" = result ]; }; then
    printf '  \033[31m%s\033[0m %s\n' "✗" \
      "この構成では build モード (--build) と check / result は使えません (E2E_BUILD_MODE=0)。" >&2
    exit 2
  fi
  # --vnc は ui だけのもの。黙って無視すると、見えないのに見える前提で待つことになる。
  if [ -n "$vnc" ] && [ "$cmd" != ui ]; then
    usage_error "--vnc は ui でしか使えません。"
  fi

  case "$cmd" in
    init)   do_init ;;
    status) do_status ;;
    clean)  do_clean ;;
    help|-h|--help) usage ;;
    run)
      acquire_lock run
      prepare "$mode"
      # 画面を見るのはテストの後なので、URL は終了時に出す。ポートを確定させるために
      # viewer はここで起こしておく(既に動いていれば何もしない)。
      vport="$(ensure_viewer)"
      # **終了コードを playwright のものに保つ。** set -e で落とすと一覧が出ないので
      # 受け止めて、出してから返す(1=テスト失敗 / 130=Ctrl+C を agent が見ている)。
      local rc=0
      compose --profile test run --rm test npx playwright test ${passthru[@]+"${passthru[@]}"} || rc=$?
      urls_after_run "$vport"
      return "$rc"
      ;;
    ui)
      acquire_lock ui
      prepare "$mode"
      export E2E_FILTER_LISTENING=1
      vport="$(ensure_viewer)"
      # **UI mode の URL は起動ごとに変わる。** ルートは trace/uiMode.html?ws=<ID> へ飛び、
      # この ID は起動のたびに新しい。前の起動のタブを再読み込みすると、止めたサーバーへ
      # 繋ぎに行って spec の一覧が空になる(サーバー側は正常。実機利用で起きた)。
      BANNER_NOTE='前に開いた UI mode のタブは閉じて、この URL から開き直す (再読み込みでは一覧が空になる)'
      if [ -n "$vnc" ]; then
        # **headed は UI mode の画面では切り替えられない**(1.61.1 と 1.63.0 の Testing Options に
        # 無い)。起動時の --headed が UI mode の各実行へ引き継がれる(実測)ので、ここで渡す。
        # headed のブラウザはディスプレイが無いと起動できないので、E2E_VNC とは必ず組にする。
        export E2E_VNC=1
        passthru=(--headed ${passthru[@]+"${passthru[@]}"})
        banner "UI mode:" "$(viewer_url ui "$vport")" "$(viewer_desc ui)。右下に noVNC のパネル。重なるので Single worker 推奨" \
               "noVNC:"   "$(viewer_url vnc "$vport")" "$(viewer_desc vnc)"
      else
        banner "UI mode:" "$(viewer_url ui "$vport")" "$(viewer_desc ui)"
      fi
      # **--service-ports は使わない。** Host へ出すのは viewer の 1 ポートだけで、
      # ここは viewer から引ける名前が付いていればよい(--name がそのまま alias になる)。
      docker rm -f "${E2E_NAME_PREFIX}.ui" >/dev/null 2>&1 || true
      compose --profile ui run --rm --name "${E2E_NAME_PREFIX}.ui" ui \
        npx playwright test --ui --ui-host=0.0.0.0 "--ui-port=$E2E_PORT" ${passthru[@]+"${passthru[@]}"}
      ;;
    report)
      ensure_image
      export E2E_BASE_URL="${E2E_DEV_BASE_URL}"
      vport="$(ensure_viewer)"
      banner "Report:" "$(viewer_url report "$vport")" "$(viewer_desc report)"
      docker rm -f "${E2E_NAME_PREFIX}.report" >/dev/null 2>&1 || true
      compose --profile ui run --rm --name "${E2E_NAME_PREFIX}.report" ui \
        npx playwright show-report --host 0.0.0.0 --port "$E2E_PORT" ${passthru[@]+"${passthru[@]}"}
      ;;
    check)
      # 結果はコミットに紐付けるので、絞り込みやモードの指定は受けない。
      if [ -n "$mode_flag" ] || [ -n "${NO_DEPS:-}" ] || [ "${#passthru[@]}" -gt 1 ]; then
        die "check が受けるのはコミットだけです(build モードで全件を回します)"
      fi
      do_check "${passthru[0]:-HEAD}"
      ;;
    result)
      [ "${#passthru[@]}" -le 1 ] || die "result が受けるのはコミットだけです"
      do_result "${passthru[0]:-HEAD}"
      ;;
    *) die "不明なコマンド: $cmd (help を見てください)" ;;
  esac
}

main "$@"
