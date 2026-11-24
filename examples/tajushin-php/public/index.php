<?php
// 公開ページの例。tajushin が書き出した断片（content/home.html）を、#content の中に読み込む。
// ヘッダーやフッターなど、ほかの部分はサイトの HTML のまま。
// 断片は include ではなく readfile で読む（include だと、断片の中の <?php を PHP として動かしてしまう）。
// ?tajushin=preview を付けて開くと、編集画面のプレビューになる（page.js）。
// ヘッダーの「編集」は、編集画面（tajushin.php）への入口。tajushin.php の名前を変えたら、ここも直す
// （入口を知られたくないなら、このリンクは消し、編集する人にだけ URL を伝える）
?>
<!doctype html>
<html lang="ja">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>サンプルのお店</title>
<?php readfile(__DIR__ . '/tajushin-head.html'); ?>
    <link rel="stylesheet" href="/site.css" />
    <script type="module" src="/page.js"></script>
  </head>
  <body>
    <header class="site-header">
      <a class="site-name" href="/">サンプルのお店</a>
      <nav><a href="/">トップ</a> <a href="/tajushin.php">編集</a></nav>
    </header>
    <main id="content" class="site-main">
<?php
// config.php の pages の home の fragment と同じファイル（場所を変えたら、ここも変える）
$fragment = __DIR__ . '/content/home.html';
if (is_file($fragment)) {
    readfile($fragment);
} else {
    echo '<p>まだ何も書かれていません。「編集」から書いてください。</p>';
}
?>
    </main>
    <footer class="site-footer">サイトのフッター（tajushin の外）</footer>
  </body>
</html>
