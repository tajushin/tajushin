#!/usr/bin/env bash
# スキル自身への指摘の下書きから、作業中のリポジトリや利用者を特定できそうなものを拾う。
# 書き換えはしない。拾った行を出すだけで、伏せるかどうかは呼んだ側が決める。
#
# 使い方:
#   bash feedback-check.sh [<語>...] <<'FEEDBACK'
#   (指摘の下書き。枠の中身)
#   FEEDBACK
#
#   <語> … 環境から取れない固有名 (案件名・顧客名・E2E_ID など)。大文字小文字を問わず探す
#
# 探すもの:
#   1. 作業中のリポジトリと利用者の名前。カレントディレクトリの git から取る
#      (ルートのディレクトリ名・remote の host / owner / repo・ブランチ名・git の user.name /
#      user.email・$USER)。3 文字未満と、どのリポジトリにもある語 (main・src など) は探さない
#   2. 形で分かるもの。ホームの絶対パス・URL・メールアドレス・IPv4・ドメイン・逆ドメイン
#      (com.<名前>.)・秘密らしい値。報告先のフォームと配布元の URL は除く
#
# 終了ステータス:
#   0   何も拾わなかった
#   1   拾った (「L<行番号>: <何として>: <拾った文字列>」を出す)。
#       秘密らしい値は、値を伏せて出す (token=<伏せた>・ghp_<伏せた>)。
#       値をもう一度画面と会話に写さないため。どこを伏せるかは行番号と名前で分かる
#   64  下書きが空
#
# **同じ中身の写しが 6 つある** (配布元の masnmt/skills の gen-commit-message・ほかのスキルとその雛形・
# setup-e2e-cli の資産)。
# スキルは別々に入れられるので 1 つにできない。
# 直すときは全部を揃える (配布元のテストが、揃っているかを見る)。
#
# bash 3.2 でも動くように書く (連想配列・mapfile を使わない)。
set -u

draft=$(mktemp) || exit 1
trap 'rm -f "$draft"' EXIT
cat > "$draft"
if ! grep -q '[^[:space:]]' "$draft"; then
  echo "下書きが空です。指摘の枠の中身を標準入力に渡すこと" >&2
  exit 64
fi

hits=$(mktemp) || exit 1
trap 'rm -f "$draft" "$hits"' EXIT

# どのリポジトリにもある語。探すと、無関係な文まで拾い続けて全部が無視される
generic=" main master develop trunk head origin dev src app web e2e test tests skills root user admin home work repo masnmt "

add_term() { # $1: 探す語 (短いもの・ありふれたものは捨てる)
  local t lower
  t=$1
  [ "${#t}" -ge 3 ] || return 0
  lower=$(printf '%s' "$t" | tr '[:upper:]' '[:lower:]')
  case "$generic" in *" $lower "*) return 0 ;; esac
  printf '%s\n' "$t" >> "$terms"
}

terms=$(mktemp) || exit 1
trap 'rm -f "$draft" "$hits" "$terms"' EXIT

# 1. 環境から取る名前 ---------------------------------------------------------
if top=$(git rev-parse --show-toplevel 2>/dev/null); then
  add_term "$(basename "$top")"
  branch=$(git symbolic-ref --short -q HEAD 2>/dev/null) && add_term "$branch"
  while IFS= read -r url; do
    u=${url%.git}
    u=${u#*://}
    u=${u#*@}
    u=${u/:/\/}
    host=${u%%/*}
    rest=${u#*/}
    repo=${rest##*/}
    owner=${rest%/*}
    owner=${owner##*/}
    case "$host" in github.com|gitlab.com|bitbucket.org|'') ;; *) add_term "$host" ;; esac
    add_term "$owner"
    add_term "$repo"
  done < <(git remote -v 2>/dev/null | awk '{print $2}' | sort -u)
fi
add_term "$(git config user.name 2>/dev/null)"
add_term "$(git config user.email 2>/dev/null)"
add_term "${USER:-$(id -un 2>/dev/null)}"
for t in "$@"; do add_term "$t"; done

report() { # $1: 何として。stdin: grep -n -o の出力
  awk -v k="$1" '{ n = $0; sub(/:.*/, "", n); s = $0; sub(/^[0-9]+:/, "", s); printf "L%s: %s: %s\n", n, k, s }' >> "$hits"
}

sort -u "$terms" | while IFS= read -r t; do
  grep -n -o -i -F -- "$t" "$draft" | report "作業中のリポジトリか利用者の名前 ($t)"
done

# 2. 形で分かるもの -----------------------------------------------------------
# 正規表現は環境変数で渡す (awk -v はエスケープを解釈し、`\.` に警告を出す)
grep -n -o -E '[A-Za-z][A-Za-z0-9+.-]*://[^[:space:])>"'"'"'`]+' "$draft" |
  ALLOWED_URL='^https?://(forms\.gle/2Eny2q2nKpQ6o8TZ6|github\.com/(masnmt/skills|vercel-labs/skills))([/?#]|$)' \
  awk '{ s = $0; sub(/^[0-9]+:/, "", s); if (s !~ ENVIRON["ALLOWED_URL"]) print }' |
  report "URL"
grep -n -o -E '(/home/|/Users/|/root/|[A-Za-z]:\\Users\\)[^[:space:]`'"'"'")]*' "$draft" |
  report "ホームの絶対パス"
grep -n -o -E '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}' "$draft" | report "メールアドレス"
grep -n -o -E '[0-9]{1,3}(\.[0-9]{1,3}){3}' "$draft" |
  grep -v -E ':(127\.0\.0\.1|0\.0\.0\.0)$' | report "IPv4"
# ドメイン。URL の中のものは URL で拾っているので、URL を消した行から探す
sed -E 's#[A-Za-z][A-Za-z0-9+.-]*://[^[:space:]]+##g' "$draft" |
  grep -n -o -i -E '([a-z0-9-]+\.)+(com|net|org|io|dev|app|co|jp|local|internal|corp|lan|cloud)([^a-z0-9.-]|$)' |
  sed -E 's/[^A-Za-z0-9]$//' |
  grep -v -i -E ':(github\.com|gitlab\.com|npmjs\.com|example\.(com|net|org)|forms\.gle)$' |
  report "ドメイン"
grep -n -o -E '(^|[^A-Za-z0-9])(com|net|org|io|jp)\.[a-z0-9-]+\.[a-z0-9.-]+' "$draft" |
  sed -E 's/^([0-9]+:)[^A-Za-z0-9]/\1/' | report "逆ドメイン"
# 秘密らしい値は、頭 (トークンの種類・代入の名前) だけを残して値を伏せる
grep -n -o -E '(ghp_|gho_|ghu_|ghs_|github_pat_|glpat-|xox[abprs]-|sk-|AKIA|AIza)[A-Za-z0-9_-]{8,}|-----BEGIN [A-Z ]*PRIVATE KEY-----' "$draft" |
  sed -E 's/^([0-9]+:)(ghp_|gho_|ghu_|ghs_|github_pat_|glpat-|xox[abprs]-|sk-|AKIA|AIza)[A-Za-z0-9_-]+$/\1\2<伏せた>/' |
  report "秘密らしい値"
grep -n -o -i -E '(password|passwd|token|secret|api[_-]?key|access[_-]?key)[[:space:]]*[:=][[:space:]]*[^[:space:]]+' "$draft" |
  sed -E 's/^([0-9]+:[^:=]*[:=][[:space:]]*).*$/\1<伏せた>/' |
  report "秘密らしい値"

if [ -s "$hits" ]; then
  sort -u "$hits" | sort -s -t: -k1.2,1n
  exit 1
fi
exit 0
