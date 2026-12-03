# レンタルサーバに近い PHP-FPM。本番向けの php.ini（php.ini-production）を元にし、よく変えてある値だけを足す
# （公式イメージには php.ini が無く、そのままでは PHP の既定値で動く）
FROM php:8.5-fpm

RUN cp "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini"
COPY local.ini "$PHP_INI_DIR/conf.d/zz-local.ini"
