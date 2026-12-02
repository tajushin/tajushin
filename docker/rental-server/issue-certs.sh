#!/usr/bin/env bash
# Caddy が使う TLS の証明書を、ホストの mkcert で発行して certs/ に置く。
# 認証局の秘密鍵はホストに置いたままにし、コンテナには証明書と鍵だけを渡す（certs/ は git の管理外）。
# ホスト名を変えたら HOSTS を直して流し直し、Caddy を起こし直す（docker compose restart caddy）。
set -euo pipefail

# 証明書に入れるホスト名
HOSTS=(tajushin.localhost localhost)

dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/certs"

if ! command -v mkcert >/dev/null; then
  echo "mkcert がありません。入れてから流し直してください（Debian・Ubuntu なら sudo apt install mkcert libnss3-tools）" >&2
  exit 1
fi
caroot="$(mkcert -CAROOT)"
if [ ! -f "$caroot/rootCA.pem" ]; then
  # 認証局が無いまま発行すると、mkcert が新しい認証局を作り、どこにも信頼されていない証明書になる
  echo "mkcert の認証局がありません（$caroot）。先に mkcert -install を流してください" >&2
  exit 1
fi

mkdir -p "$dir"
mkcert -cert-file "$dir/local.pem" -key-file "$dir/local-key.pem" "${HOSTS[@]}"
echo "証明書を ${dir}/ に置きました（${HOSTS[*]}）"
