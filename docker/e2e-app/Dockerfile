# E2E が相乗りするデモの開発サーバ。依存は volume（node_modules）に入れる
FROM node:24

# node_modules の volume は、初めて付けたときにこのフォルダの持ち主を引き継ぐ。root のままだと、開発サーバの利用者で動かす npm ci が書き込めない。
# 利用者は e2e-cli.sh の build モード（E2E_UID・E2E_GID。既定はホストの id -u・id -g）とそろえる（compose.yml の args）
ARG UID=1000
ARG GID=1000
RUN mkdir -p /srv/node_modules && chown "$UID:$GID" /srv/node_modules
