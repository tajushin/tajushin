#!/bin/sh
# cron の代わり（開発環境の compose.yml だけで使う）。起動したときに 1 回、その後は毎分 0 秒に tajushin.php tick を動かす。
# tick は、期間の始まり・終わりを過ぎていたら、公開する断片（htmx 版）・公開ページ（static 版）を出し分け直す。
# 本番（レンタルサーバ）では、サーバの cron に次の 1 行を書く（php のパスは、サーバの説明に合わせる）:
#   * * * * * /usr/bin/php /home/<利用者>/<置いた場所>/public/tajushin.php tick
set -u

tick() {
  php /srv/site/public/tajushin.php tick || echo "tajushin.php tick が失敗しました（終了コード $?）" >&2
}

tick
while :; do
  # 次の分の 0 秒まで待つ（date +%S は 08 のように 0 を付けるので、外してから引く）
  s=$(date +%S)
  sleep $((60 - ${s#0}))
  tick
done
