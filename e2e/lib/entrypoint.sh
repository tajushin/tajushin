#!/bin/sh
# E2E(Playwright)コンテナの PID 1。image の ENTRYPOINT に焼き込み、実行したいコマンドは
# 呼び出し側が引数で渡す（このスクリプトが "$@" として起動する）。
#
# 役割は3つだけ。どれも「コンテナの中でしかできない」ことに絞ってある:
#   1) UI mode の `Listening on http://0.0.0.0:<port>` を抑制する
#      ($E2E_FILTER_LISTENING が設定されているときだけ。コンテナ内の bind アドレスは
#      Host からクリックできず、呼び出し側が出すバナーと二重で紛らわしい)
#   2) SIGINT/SIGTERM を受けて子プロセスを確実に終わらせる(常時)
#      (playwright/npx は SIGINT を返さないため、Ctrl+C でコンテナが残るのを防ぐ)
#   3) 仮想ディスプレイと noVNC を立てる($E2E_VNC=1 のときだけ。`ui --vnc` が立てる)
#
# ポート番号のフラグ付与とバナー表示はホスト側(e2e-cli.sh)が持つ。ここでコマンド文字列を
# 覗いて挙動を変えることはしない(`case " $* "` による推測をやめ、呼び出し側が
# $E2E_FILTER_LISTENING で明示する形にした)。
#
# 想定する実行イメージ: mcr.microsoft.com/playwright:*-jammy
set -eu

# --- 子プロセスの起動と signal 中継 ------------------------------------------
# playwright(npx 経由)は SIGINT を親に返さないため、`docker compose run` を Ctrl+C で
# 抜けてもコンテナが Up のまま残る(実機検証済み)。そこでこのスクリプトが PID 1 側に
# 残って trap し、子プロセスグループへ明示的にシグナルを送る。
#
# `exec` してしまうと trap する主体が消えるので、ここでは exec せず background 起動 + wait。
# shellcheck disable=SC2317  # trap から間接的に呼ばれるため到達不能に見えるだけ。
term() {
  if [ -n "${CHILD_PID:-}" ]; then
    # 子(と、その配下)にシグナルを送る。既に終了していてもエラーにしない。
    kill -TERM "$CHILD_PID" 2>/dev/null || true
    # playwright の後始末(サーバー停止・レポート flush)を少し待つ。
    wait "$CHILD_PID" 2>/dev/null || true
  fi
  stop_vnc
  exit 0
}
trap term INT TERM

# --- 仮想ディスプレイと noVNC(E2E_VNC=1 のときだけ) --------------------------
# `ui --vnc` で、UI mode から走らせた headed のブラウザを見るためのもの。
#   Xvfb :99 → x11vnc(127.0.0.1:5900・閲覧専用) → websockify + noVNC(:6080)
# 6080 を viewer(Caddyfile.viewer の *.vnc.e2e.localhost)が引く。**x11vnc は
# 127.0.0.1 にしか bind しない** — 外から届くのは websockify 経由の閲覧だけにする。
# headed にするのは呼び出し側(--headed を渡す)。ここは DISPLAY を用意するだけ。
VNC_PIDS=''
start_vnc() {
  Xvfb :99 -screen 0 1440x900x24 -nolisten tcp >/tmp/e2e-xvfb.log 2>&1 &
  VNC_PIDS=$!
  # Xvfb がソケットを作るまで待つ。先に x11vnc を起こすと、繋がらずに終わってしまう。
  i=0
  while [ ! -S /tmp/.X11-unix/X99 ]; do
    i=$((i + 1))
    if [ "$i" -gt 50 ]; then
      echo "e2e: Xvfb が起動しません" >&2
      cat /tmp/e2e-xvfb.log >&2
      exit 1
    fi
    sleep 0.1
  done
  export DISPLAY=:99
  x11vnc -display :99 -forever -shared -viewonly -nopw -localhost -rfbport 5900 -quiet \
    >/tmp/e2e-x11vnc.log 2>&1 &
  VNC_PIDS="$VNC_PIDS $!"
  websockify --web /usr/share/novnc 6080 localhost:5900 >/tmp/e2e-websockify.log 2>&1 &
  VNC_PIDS="$VNC_PIDS $!"

  # UI mode の中のパネルは、image の /opt/e2e-deps に埋め込んである(Dockerfile)。
  # **host 側の node_modules に playwright があると、npx はそちらを使う**(bind mount の中が
  # 先に見つかる。実測)。そのとき配信される uiMode.html には埋め込みが無く、パネルは
  # 黙って出ない。実際に使われる方を引いて確かめ、無ければ知らせる。
  ui_html="$(node -p 'require("path").join(require("path").dirname(require.resolve("playwright-core/package.json")), "lib/vite/traceViewer/uiMode.html")' 2>/dev/null || true)"
  if [ -z "$ui_html" ] || ! grep -q 'e2e-vnc-panel' "$ui_html" 2>/dev/null; then
    echo "e2e: UI mode の中に noVNC のパネルは出ません (使われる playwright-core: ${ui_html:-不明})。" >&2
    echo "e2e: host 側の node_modules に playwright があるとそちらが使われます。noVNC は別のタブで開いてください。" >&2
  fi
}
stop_vnc() {
  # shellcheck disable=SC2086  # PID の空白区切りをそのまま複数引数として渡したい。
  [ -z "$VNC_PIDS" ] || kill $VNC_PIDS 2>/dev/null || true
}
if [ "${E2E_VNC:-}" = 1 ]; then
  start_vnc
fi

# UI mode のときだけ `Listening on http://0.0.0.0:<port>` を落とす。
#
# 重要: フィルタを `"$@" | grep ...` のパイプで書くと、待てるのはパイプライン全体
# (= 最後の grep)の終了コードになり、playwright がテスト失敗で 1 を返しても grep が 0 を
# 返して成功扱いになる(実機で確認: 失敗テストなのに EXIT=0)。POSIX sh に PIPESTATUS は
# 無いので、FIFO を挟んで「フィルタは別プロセス・待つのは playwright 本体」に分離する。
# grep は行単位でバッファするため、UI mode の進捗表示が遅れないよう --line-buffered を付ける。
# grep -v は全行除去されると exit 1 を返すが、こちらは待たないので影響しない。
if [ -n "${E2E_FILTER_LISTENING:-}" ]; then
  FIFO="$(mktemp -u /tmp/e2e-filter.XXXXXX)"
  mkfifo "$FIFO"
  grep --line-buffered -v '^Listening on http://0\.0\.0\.0:' <"$FIFO" &
  FILTER_PID=$!
  "$@" >"$FIFO" 2>&1 &
  CHILD_PID=$!
  # 重要: FIFO はここで消さず、grep を待った後で消す。裏の 2 つが FIFO を開くのは fork の
  # 後なので、ここで消すと開く前に消えることがある。片方が開けないと、もう片方の open が
  # 相手を待ち続け、コンテナが止まったままになる(dash で同じ順を 12 本並べて 2000 回ずつ
  # 回すと、読み手が "No such file" で開けない回が出た。実測)。
else
  "$@" &
  CHILD_PID=$!
fi

# 子の終了コードを取る。
#
# 重要: ここを `while kill -0 "$CHILD_PID"; do ... done` で囲ってはいけない。子が先に
# 終了していると kill -0 が偽になりループ本体が一度も走らず、EXIT_CODE 未設定＝0 扱いで
# 失敗を握り潰す(実機で確認: 子が exit 1/7 でもラッパーが 0 を返した)。
# シグナルで wait が中断された場合(=128超)だけ、子の本当の終了を待ち直す。
wait "$CHILD_PID" && EXIT_CODE=0 || EXIT_CODE=$?
while [ "$EXIT_CODE" -gt 128 ] && kill -0 "$CHILD_PID" 2>/dev/null; do
  wait "$CHILD_PID" && EXIT_CODE=0 || EXIT_CODE=$?
done

# フィルタ(grep)が残りを吐き出し切るのを待つ(待たないと最終行が欠けることがある)。
if [ -n "${FILTER_PID:-}" ]; then
  wait "$FILTER_PID" 2>/dev/null || true
  rm -f "$FIFO"
fi

stop_vnc
exit "$EXIT_CODE"
