# レンタルサーバに近い環境で tajushin.php を動かす

`examples/tajushin-php/`（[PHP のサーバで使う](../../docs/guide/tajushin-php.md)）を、レンタルサーバに近い環境で動かして確かめるための Docker の構成。
Apache 2.4 ＋ PHP-FPM 8.5 で配信し、前段の Caddy で TLS を終える（前段の nginx の後ろに Apache がいるレンタルサーバと同じ形）。Apache は `.htaccess` を読む。

| URL | 経路 | 見るもの |
| --- | --- | --- |
| https://tajushin.localhost/ | Caddy（TLS を終える）→ Apache → PHP-FPM | ふだんの確認。PHP には `X-Forwarded-Proto: https` で届く |
| http://localhost:8080/ | Apache → PHP-FPM | TLS 無しで開いたときの振る舞い（`localhost` では、`tajushin.php` の「HTTPS で開いていません」の注意は出ない。出すなら `Host` を変える） |

どちらも、このマシンの中（127.0.0.1）からだけ開ける。

## 使い方

```sh
npm run build                         # dist/tajushin-php/ を作る（配布物も中に入る）
cd docker/rental-server
bash issue-certs.sh                   # TLS の証明書（mkcert）。ホスト名を変えたときも流し直す
docker compose up -d --build
```

配信するのは `dist/tajushin-php/`（レンタルサーバにアップロードするものと同じ）。`config.php`・`data/` は公開ディレクトリ（`public/`）の外にある。

- **編集する人を足す。** `https://tajushin.localhost/tajushin.php` を開くと、ID とパスワードから `config.php` の `users` に足す行を作る画面が出る。
  その行を `dist/tajushin-php/config.php` に足す。
- **`npm run build` を流し直すと、`dist/tajushin-php/` は作り直される。** 足した編集する人・保存した内容（`data/`）・書き出した断片・画像も消える。
  `tajushin.php` を直したあと、例だけを作り直すなら `node scripts/build-examples.ts`（これも作り直す）。
- **ガイドの「公開ディレクトリの外に置けないとき」（`.htaccess` で守る作り）も、ここで確かめられる。** `config.php` と `data/` を `dist/tajushin-php/public/` に移し（`tajushin.php` の `EDIT_CONFIG` も直す）、ガイドの `.htaccess` を置く。

- 止める: `docker compose down`
- PHP のエラー: `docker compose logs php`（画面には出さない。`php.ini-production` と同じ）。Apache のログ: `docker compose logs apache`

## 証明書

証明書は、ホストの mkcert が発行する（`issue-certs.sh`）。mkcert の認証局を信頼したブラウザなら、警告は出ない。
認証局の秘密鍵はホストに置いたままで、コンテナには証明書と鍵（`certs/`。git の管理外）だけを渡す。

初めてなら、マシンに 1 回だけ次をする。

```sh
mkcert -install                       # 認証局を作り、このマシンの信頼ストアに入れる
```

**WSL2 では、それだけでは足りない。** ブラウザは Windows 側で動いているので、認証局を Windows の証明書ストアにも取り込む。

```sh
wslpath -m "$(mkcert -CAROOT)/rootCA.pem"     # Windows から見えるパスを出す
```

```powershell
# Windows の PowerShell
Import-Certificate -CertStoreLocation Cert:\CurrentUser\Root -FilePath <wslpath で出たパス>
```

取り込めたかは、Windows で `certmgr` を開き、「信頼されたルート証明機関」→「証明書」に `mkcert <利用者>@<ホスト名>` があるかで見る。

## 合わせてあるもの

- **PHP の設定。** `php.ini-production` を元にし、送れる大きさ（`post_max_size`・`upload_max_filesize`）だけを足した（`php/local.ini`）。
- **PHP を動かす利用者。** 共用のレンタルサーバの多くと同じく、ファイルの持ち主と同じ利用者で動かす。
  持ち主と違う利用者で動かすときの書き込みの権限を見るなら、`LOCAL_UID`・`LOCAL_GID` を変えて起こし直す（`www-data` は 33）。
- **`open_basedir`。** PHP が読み書きできる場所を限るレンタルサーバもある。試すなら `php/local.ini` の行を外して `docker compose up -d --build`。
- **HTTPS の見分け方。** PHP には `HTTPS` を渡さず、`X-Forwarded-Proto` で見分けさせる（TLS をプロキシで終えるサーバと同じ）。
- **接続元の IP アドレス。** 前段の Caddy が付けた `X-Forwarded-For` から戻すので、PHP の `$_SERVER['REMOTE_ADDR']` は本当の接続元になる。
  TLS 無しの直の口からは `X-Forwarded-For` を偽れる（手元で確かめるための口なので、そのままにしている）。
- **`.htaccess`。** 公開ディレクトリで `.htaccess` を読む（`AllowOverride All`）。`mod_rewrite`・`mod_headers`・`mod_expires` も使える。
- **送れる大きさ。** PHP の `post_max_size`・`upload_max_filesize`（16MB）で決まる（Apache の `LimitRequestBody` の既定は 1GiB）。
- **PATH_INFO。** `/index.php/…` も PHP に渡す。
- **`.` で始まるもの。** Apache の既定のとおり、`.ht` で始まるもの（`.htaccess`・`.htpasswd`）だけを出さない。ほかの `.` で始まるものは出る。
- **`.htaccess` の `php_value`・`php_flag` は効かない。** PHP-FPM で動かすので、PHP の設定は `.user.ini` で変える。
- **`$_SERVER['HTTPS']` で HTTPS を見分けるアプリなら**、`apache/site.conf` のコメントのとおりに足す。

## 合わせていないもの

- **前段のサーバに固有の振る舞い。** 前段の nginx が静的なファイルを自分で返すサーバでは、そのファイルに `.htaccess` が効かない（`data/` の JSON を `.htaccess` で守る作りなら、実際のサーバで確かめる）。前段の送れる大きさの上限も、サーバごとに違う。ここ（Caddy は全部を Apache へ渡す）では確かめられない。
- **サーバごとの PHP の設定の違い**（無効にした関数・拡張・上限の値）と、**実際の証明書**。ここで動いても、実際のサーバで一度は確かめる。
