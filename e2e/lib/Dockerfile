# E2E(Playwright)実行用イメージ。依存を焼き込むことで「初回は npm install が要る」という
# 運用手順そのものを無くす(旧 e2e-install サービス / playwright 専用 volume は不要になった)。
#
# タグは @playwright/test のバージョンと厳密一致させること(不一致はブラウザ起動失敗の主因)。
# **版はここに書かない。** 呼び出し側(common.sh の do_init)が生成先の package-lock.json から
# 読んで --build-arg で渡す。既定値を置くと、渡し忘れたときに黙って別の版で build される。
# 手で build するなら --build-arg E2E_PLAYWRIGHT_VERSION=<lock の版> を付けること。
ARG E2E_PLAYWRIGHT_VERSION
FROM mcr.microsoft.com/playwright:v${E2E_PLAYWRIGHT_VERSION}-jammy

# `ui --vnc` で headed のブラウザを noVNC 越しに見るための道具。Xvfb は base image に
# 同梱済みなので足さない(xvfb-run は無いので entrypoint.sh が Xvfb を直接起こす)。
# 使うのは E2E_VNC=1 のときだけで、headless の run / check には影響しない。
# **DEBIAN_FRONTEND を外さないこと。** 依存で入る tzdata が地域を対話で聞き、build が
# 黙って止まる(実測)。
RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      x11vnc novnc websockify \
 && rm -rf /var/lib/apt/lists/*

# 依存は /opt/e2e-deps に入れる。
#
# 重要: テストコードのある木(例 frontend/)は実行時に bind mount されるため、その配下
# (例 /work/e2e/node_modules)へ入れると **host 側の内容で覆われて消える**。実際 host には
# 空の node_modules ディレクトリが存在し、これが image 側を隠す(実測)。
# bind mount が届かない /opt に置くことでこの競合を避ける。
WORKDIR /opt/e2e-deps
COPY package.json package-lock.json ./

# ブラウザは base image の /ms-playwright に同梱済み(タグでバージョンが一致している)。
# 再ダウンロードさせない。
RUN PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm ci

# UI mode の画面に noVNC のパネルを埋め込む(vnc-panel.js。`ui --vnc` のときだけ出る)。
# UI mode に外から画面を足す口は無いので、playwright-core の uiMode.html の </body> の
# 前へ <script> を差し込む。**ファイル名に版の hash が入るのは中身の js/css で、
# uiMode.html と </body> は版をまたいで変わらない**ので、Playwright を上げても差し込める。
# **差し込めなかったら build を止める** — 黙ってパネルの無い image ができると、
# 映らない理由が分からなくなる。
COPY --from=assets vnc-panel.js /opt/e2e-vnc-panel.js
RUN set -eu; n=0; \
    for f in $(find /opt/e2e-deps/node_modules -path '*/playwright-core/lib/vite/traceViewer/uiMode.html'); do \
      node -e ' \
        const fs = require("fs"); const [f, p] = process.argv.slice(1); \
        const h = fs.readFileSync(f, "utf8"); \
        if (!h.includes("</body>")) { console.error("uiMode.html に </body> がありません: " + f); process.exit(1); } \
        fs.writeFileSync(f, h.replace("</body>", "<script>" + fs.readFileSync(p, "utf8") + "</script></body>")); \
      ' "$f" /opt/e2e-vnc-panel.js; \
      n=$((n + 1)); \
    done; \
    [ "$n" -gt 0 ] || { echo "playwright-core の uiMode.html が見つかりません" >&2; exit 1; }

# Node は import 元から上方向に node_modules を探す。テストが /work/e2e/tests/ にある場合、
#   /work/e2e/tests/node_modules → /work/e2e/node_modules(bind mount で空) → /work/node_modules
#   → /node_modules
# と辿るので、`/` 直下に symlink を置けば必ず解決できる。**`/` 直下なので bind mount に
# 潰されない**(/work/e2e/node_modules への symlink では潰されるため不可)。
# NODE_PATH は CJS の require 用の保険(playwright の CLI は CJS)。
RUN ln -s /opt/e2e-deps/node_modules /node_modules
ENV NODE_PATH=/opt/e2e-deps/node_modules \
    PATH=/opt/e2e-deps/node_modules/.bin:$PATH

# PID 1。役割はコメント参照(Listening 抑制と signal 中継のみ)。
COPY --from=assets entrypoint.sh /usr/local/bin/entrypoint.sh
ENTRYPOINT ["sh", "/usr/local/bin/entrypoint.sh"]
