# .htaccess を読む Apache 2.4。.php は PHP-FPM（php:9000）に渡す
FROM httpd:2.4

# .htaccess でよく使うモジュール（書き換え・期限。ヘッダは元から有効）と、PHP-FPM に渡すもの・接続元の IP を戻すものを有効にする。
# 公式イメージの httpd.conf の書き方が変わって有効にできなかったら、build を止める（足りないイメージを黙って作らない）
RUN sed -i -E 's/^#(LoadModule (proxy_module|proxy_fcgi_module|rewrite_module|remoteip_module|expires_module) )/\1/' conf/httpd.conf \
 && test "$(grep -cE '^LoadModule (proxy_module|proxy_fcgi_module|rewrite_module|remoteip_module|expires_module) ' conf/httpd.conf)" = 5 \
 && echo 'Include conf/extra/site.conf' >> conf/httpd.conf
COPY site.conf conf/extra/site.conf
