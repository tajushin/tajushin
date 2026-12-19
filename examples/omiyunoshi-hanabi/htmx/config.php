<?php
// tajushin.php の設定。公開ディレクトリ（public/）の外に置く（ブラウザから読めないように）。
// tajushin.php は、自分のフォルダの 1 つ上にあるこのファイルを読む（置き場所を変えたら、tajushin.php の EDIT_CONFIG を直す）

return [
    // 編集できる人。ID => パスワードのハッシュ（password_hash() で作ったもの）。
    // 1 人もいないうちは、tajushin.php を開くと、ID とパスワードからこの行を作る画面が出る
    'users' => [
        // 'hanako' => '$2y$12$……',
    ],

    // 編集できるページ。ID（英小文字・数字・-）=> 設定。ここに無いページは、読むことも書くこともできない
    // おみゆの市花火大会のページ（index.html）には、編集できる区画が 2 つある。区画ごとに 1 つのページとして編集する
    // （どちらも同じ index.html が htmx で取り込む。ID は site.js の areas のキーと、公開する断片のファイル名は index.html の hx-get と合わせる）
    'pages' => [
        'alert' => [
            // 編集画面のページの一覧に出す名前
            'label' => '特別なお知らせ（一番上の欄）',
            // 保存したときに書き出す断片。表示条件を評価する前のもので、期間の外のブロックも入っているので、公開しない（公開ディレクトリの外に置く）
            'fragment' => __DIR__ . '/data/fragments/alert.html',
            // 公開する断片。fragment を今の日時の期間で出し分けたもの。公開ページ（index.html）が htmx で取り込む。
            // 保存したときと、期間の始まり・終わりを過ぎたとき（cron で毎分動かす tajushin.php tick）に書く
            'published' => __DIR__ . '/public/content/alert.html',
            // 編集画面のプレビューに読み込む URL（公開ページに ?tajushin=preview を付け、どの区画を描くかを area で渡す）
            'preview' => '/index.html?tajushin=preview&area=alert',
        ],
        'news' => [
            'label' => 'おしらせ',
            'fragment' => __DIR__ . '/data/fragments/news.html',
            'published' => __DIR__ . '/public/content/news.html',
            'preview' => '/index.html?tajushin=preview&area=news',
        ],
    ],

    // 保存した内容（JSON）・保存の記録・ログインの失敗の記録を置くフォルダ。公開ディレクトリの外にする
    'data_dir' => __DIR__ . '/data',

    // 画像を置くフォルダと、その公開 URL（フォルダの中のパスがこの後ろに付く）
    'media_dir' => __DIR__ . '/public/media',
    'media_url' => '/media/',
    // 1 枚の画像の大きさの上限（バイト）。PHP の post_max_size より小さくする
    'max_image_bytes' => 5 * 1024 * 1024,

    // ログインしたままにする時間（秒）。この間に何も操作しなければ、ログインし直す
    'session_idle' => 2 * 60 * 60,
    // ログインの失敗がこの回数続いたら、同じ IP アドレスからはしばらく受け付けない
    'login_max_failures' => 5,
    // 受け付けない時間（秒）
    'login_lock_seconds' => 15 * 60,

    // 保存の記録と、ページの一覧に出す時刻のタイムゾーン
    'timezone' => 'Asia/Tokyo',
];
