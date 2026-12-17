<?php
declare(strict_types=1);

// tajushin の編集画面と、保存の API。PHP のサーバで、保存するときに静的な HTML（断片）を書き出す例。
//
//   tajushin.php                    ログイン → 編集できるページの一覧
//   tajushin.php?page=<ID>          そのページの編集画面（tajushin の mountEditor。editor.js）
//   tajushin.php?api=load|save|asset|token   編集画面が呼ぶ API（ログインと CSRF のトークンが要る）
//
// 置いた後に、このファイルの名前を変えてよい（入口を見つけにくくするなど。自分を指す URL は self_url() から作る）。
// 名前を変えたら、公開ページの「編集」のリンクだけを直す（docs/guide/tajushin-php.md の「名前を変える」。おみゆの市花火大会のページには置いていない）
//
// おみゆの市花火大会の static 版では、tajushin-php-0.1.0.zip の tajushin.php に、公開ページを作る処理（generate）を足した:
//   保存のたびに、設定（config.php）の generate のひな形の <!--tajushin:ID-->…<!--/tajushin:ID--> の間を、ページの断片に
//   置き換えて、公開ページ（静的な HTML）を書き出す。ひな形が公開ページより新しければ、ログインしたときにも作り直す。
//   公開ページは静的な HTML だけになり、見るときに PHP も JavaScript の取り込みも要らない
//   （足したところは「公開ページを作る」の節と、api_save・pages_page・editor_page の generate を呼ぶ行）
//
// 守っていること:
// - 編集できる人は、設定（config.php）の ID とパスワードのハッシュで決める。ログインの失敗が続いたら、しばらく受け付けない
// - 書き換える要求（POST）は、セッションの CSRF のトークンと、Origin・Sec-Fetch-Site を確かめる
// - 書き込めるのは、設定に書いたページの JSON と断片、generate の公開ページ、画像のフォルダの中だけ。ページの ID と画像の公開パスは決まった形に限る
// - 保存した内容（JSON）と設定は、公開ディレクトリの外に置く
//
// 守っていないこと: 送られてきた HTML（断片）は検査せずに書き出す。HTML の安全は、ブラウザの tajushin の Renderer
// （リッチテキストのサニタイズなど）に任せている。編集できる人を信頼できるときだけ使う（docs/guide/tajushin-php.md）

/** 設定ファイル。公開ディレクトリの外に置く */
const EDIT_CONFIG = __DIR__ . '/../config.php';

/** 保存した内容の形（tajushin の RootSnapshot の format）。tajushin の版を上げて形が変わったら、ここも直す */
const SNAPSHOT_FORMAT = 'tajushin/1';
// 形を確かめる正規表現は \z で終える（$ は末尾の改行の前でも当たり、"a.png\n" のような名前を通してしまう）
/** ページの ID */
const PAGE_ID = '/^[a-z0-9][a-z0-9-]{0,63}\z/';
/** 編集する人の ID */
const USER_ID = '/^[A-Za-z0-9._-]{1,64}\z/';
/** パスワードの長さの下限 */
const PASSWORD_MIN_LENGTH = 12;
/**
 * 画像の公開パス（media_url より後ろ）。英数字と . _ - の名前を / で区切ったもの（tajushin の編集画面が受け付ける形と同じ）。
 * 名前は . で始めない（.. や .htaccess を作らせない）。拡張子は受け付ける画像の種類に限る
 */
const MEDIA_PATH = '~^(?:[A-Za-z0-9_-][A-Za-z0-9._-]*/)*[A-Za-z0-9_-][A-Za-z0-9._-]*\.(png|jpe?g|gif|webp|avif)\z~i';
/** 受け付ける画像の拡張子と、中身の種類 */
const IMAGE_TYPES = [
    'png' => 'image/png',
    'jpg' => 'image/jpeg',
    'jpeg' => 'image/jpeg',
    'gif' => 'image/gif',
    'webp' => 'image/webp',
    'avif' => 'image/avif',
];
/** 保存の要求（JSON と HTML）の大きさの上限（バイト） */
const MAX_SAVE_BYTES = 8 * 1024 * 1024;
/**
 * 公開ページのひな形の中の、ページの断片に置き換える範囲の印（static 版で足した）。<!--tajushin:ID--> から <!--/tajushin:ID--> まで
 * （ID はページの ID）。PHP の const は、その行まで動いたときに決まるので、ほかの const と同じく、要求を受ける処理より前に書く
 */
const GENERATE_MARK = '/(<!--tajushin:([a-z0-9][a-z0-9-]*)-->)(.*?)(<!--\/tajushin:\2-->)/s';
/** 無い ID でログインしようとしたときにも、パスワードの照合に同じだけ時間をかけるためのハッシュ（中身に意味は無い） */
const DUMMY_HASH = '$2y$12$VXqO0ywUHZYnDyCulcj3geZCGWaADnOIxVOdZdg9cxjaF1K.73uI.';

/** 要求を断るときの例外。API では JSON の { message, code } に、画面ではエラーの画面にする */
final class HttpError extends Exception
{
    /** reason は、API の応答の code に入れる見分け用の名前（"csrf" なら、編集画面がトークンを読み直してやり直す） */
    public function __construct(public readonly int $status, string $message, public readonly ?string $reason = null)
    {
        parent::__construct($message);
    }
}

if (PHP_VERSION_ID < 80300) {
    http_response_code(500);
    exit(basename(__FILE__) . ' には PHP 8.3 以上が要ります（今は ' . PHP_VERSION . '）。');
}

send_security_headers();
$config = load_config();
start_session($config);
$api = $_GET['api'] ?? null;
// 受け止めるのは HttpError だけ。ほかの例外（思わぬ失敗）は PHP の致命的エラーになり、API でも JSON ではなく
// PHP のエラーの画面が返る（editor.js は理由を読めず「/tajushin.php が 500 を返しました」のように出す）。
// いつか、ここで Throwable も受け止めて、API には JSON の 500（{ message }）を、画面にはエラーの画面を返すようにするかもしれない
// （そのときは、例外の中身をそのまま返さず、error_log に書く。パスなどを外に見せないように）
try {
    if (is_string($api)) {
        handle_api($config, $api);
    }
    handle_page($config);
} catch (HttpError $e) {
    if (is_string($api)) {
        respond_json($e->status, ['message' => $e->getMessage()] + ($e->reason === null ? [] : ['code' => $e->reason]));
    }
    http_response_code($e->status);
    render_page('エラー', '<p class="error">' . h($e->getMessage()) . '</p><p><a href="' . h(self_url()) . '">戻る</a></p>');
}

// ───────────── 設定・セッション ─────────────

function load_config(): array
{
    if (!is_file(EDIT_CONFIG)) {
        http_response_code(500);
        exit('設定ファイル（config.php）が見つかりません。' . basename(__FILE__) . ' の EDIT_CONFIG を、置いた場所に合わせてください。');
    }
    $config = require EDIT_CONFIG;
    foreach (array_keys($config['users']) as $user) {
        if (!preg_match(USER_ID, (string)$user)) {
            http_response_code(500);
            exit("config.php の users の ID「{$user}」に、使えない文字があります。");
        }
    }
    foreach (array_keys($config['pages']) as $id) {
        if (!preg_match(PAGE_ID, (string)$id)) {
            http_response_code(500);
            exit("config.php の pages の ID「{$id}」は、英小文字・数字・- にしてください。");
        }
    }
    foreach ($config['generate'] ?? [] as $output => $template) {
        if (!is_string($output) || !is_string($template)) {
            http_response_code(500);
            exit('config.php の generate は、「作るファイル => ひな形」のパスの組で書いてください。');
        }
    }
    // 保存の記録とページの一覧の時刻
    date_default_timezone_set($config['timezone']);
    return $config;
}

function send_security_headers(): void
{
    header('X-Content-Type-Options: nosniff');
    // 編集画面を、ほかのサイトの iframe に入れさせない（クリックジャッキング）
    header('X-Frame-Options: DENY');
    header("Content-Security-Policy: frame-ancestors 'none'");
    // ほかのページ（プレビューに読み込む公開ページなど）には、この PHP の URL を渡さず origin だけを渡す（名前を変えた入口を、
    // 公開ページのアクセス解析などに残さない）。no-referrer にはしない（POST の Origin が null になり、check_request_origin が断る）
    header('Referrer-Policy: strict-origin');
    header('Cache-Control: no-store');
}

function start_session(array $config): void
{
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    session_name('tajushin_edit');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => self_dir(), // この PHP のあるフォルダ
        'secure' => is_https(),
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
    session_start();
    $now = time();
    // しばらく操作しなかったら、ログインし直す
    if (isset($_SESSION['user']) && $now - ($_SESSION['seen'] ?? 0) > $config['session_idle']) {
        $_SESSION = [];
        session_regenerate_id(true);
    }
    $_SESSION['seen'] = $now;
    $_SESSION['csrf'] ??= bin2hex(random_bytes(32));
}

function is_https(): bool
{
    $https = $_SERVER['HTTPS'] ?? '';
    // TLS をプロキシで終える共用サーバのため。偽っても Cookie に Secure が付くだけなので、信じてよい
    return ($https !== '' && $https !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
}

/**
 * この PHP の URL のパス（"/tajushin.php" など）。ファイル名は書かずに、要求から求める（置いた後に名前を変えても動くように）。
 * 自分を指す URL（フォームの送り先・リダイレクト・API・Cookie のパス）は、どれもここから作る
 */
function self_url(): string
{
    // SCRIPT_NAME はデコードした名前なので、区切りごとにエンコードし直す（名前の # ? % を、URL の記号として読ませない）
    return implode('/', array_map('rawurlencode', explode('/', $_SERVER['SCRIPT_NAME'])));
}

/** この PHP のあるフォルダの URL のパス（"/" で終わる）。同じフォルダの editor.js と、セッションの Cookie のパスに使う */
function self_dir(): string
{
    return rtrim(dirname(self_url()), '/\\') . '/';
}

function current_user(): ?string
{
    return $_SESSION['user'] ?? null;
}

// ───────────── 要求の確かめ ─────────────

/** 書き換える要求が、このサイトの画面から来たか（CSRF） */
function check_request_origin(?string $token): void
{
    // ブラウザが付ける Origin と Sec-Fetch-Site で、ほかのサイトからの要求を断る（付いていなければトークンだけで判断する）
    $origin = $_SERVER['HTTP_ORIGIN'] ?? null;
    if ($origin !== null && parse_url($origin, PHP_URL_HOST) !== host_without_port($_SERVER['HTTP_HOST'] ?? '')) {
        throw new HttpError(403, 'ほかのサイトからの要求は受け付けません。');
    }
    $site = $_SERVER['HTTP_SEC_FETCH_SITE'] ?? null;
    if ($site !== null && $site !== 'same-origin' && $site !== 'none') {
        throw new HttpError(403, 'ほかのサイトからの要求は受け付けません。');
    }
    if ($token === null || !hash_equals($_SESSION['csrf'], $token)) {
        throw new HttpError(403, '画面が古くなっています。開き直してから、もう一度してください。', 'csrf');
    }
}

function host_without_port(string $host): string
{
    return preg_replace('/:\d+$/', '', $host) ?? $host;
}

function require_method(string $method): void
{
    if ($_SERVER['REQUEST_METHOD'] !== $method) {
        throw new HttpError(405, "{$method} で送ってください。");
    }
}

/** 画面のフォームからの POST だけを受け付ける（POST であることと、CSRF のトークン・送り元を確かめる） */
function require_form_post(): void
{
    require_method('POST');
    check_request_origin($_POST['csrf'] ?? null);
}

/** ?page= のページの設定。設定に無いページは断る */
function requested_page(array $config): array
{
    $id = $_GET['page'] ?? '';
    if (!is_string($id) || !isset($config['pages'][$id])) {
        throw new HttpError(404, '編集できるページではありません。');
    }
    return ['id' => $id] + $config['pages'][$id];
}

// ───────────── API（編集画面の editor.js が呼ぶ） ─────────────

function handle_api(array $config, string $api): never
{
    if (current_user() === null) {
        throw new HttpError(401, 'ログインが切れました。別のタブで ' . self_url() . ' を開いてログインし直してから、もう一度保存してください。');
    }
    if ($api === 'token') {
        // ログインし直すとトークンが変わるので、開いたままの編集画面が読み直す。ほかのサイトからは、応答を読めない
        require_method('GET');
        respond_json(200, ['csrf' => $_SESSION['csrf']]);
    }
    check_request_origin($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null);
    match ($api) {
        'load' => api_load($config),
        'save' => api_save($config),
        'asset' => api_asset($config),
        default => throw new HttpError(404, '無い API です。'),
    };
}

/** 保存した内容（RootSnapshot）を返す。まだ無ければ 404 */
function api_load(array $config): never
{
    require_method('GET');
    $page = requested_page($config);
    $json = @file_get_contents(snapshot_path($config, $page['id']));
    if ($json === false) {
        respond_json(404, null);
    }
    respond_raw_json(200, $json);
}

/**
 * 保存する。本文は { snapshot, baseRevision, html }。baseRevision が保存してある版と違えば 409 で、保存してある内容を返す。
 * 保存できたら、JSON を data/pages/ に、html を設定の断片のファイルに書き出す
 */
function api_save(array $config): never
{
    require_method('POST');
    $page = requested_page($config);
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > MAX_SAVE_BYTES) {
        throw new HttpError(413, 'ページが大きすぎて保存できません。');
    }
    $body = decode_json((string)file_get_contents('php://input'), new HttpError(400, '保存する内容が JSON ではありません。'));
    $snapshot = $body->snapshot ?? null;
    $baseRevision = $body->baseRevision ?? null;
    $html = $body->html ?? null;
    if (
        !$snapshot instanceof stdClass ||
        ($snapshot->format ?? null) !== SNAPSHOT_FORMAT ||
        ($snapshot->id ?? null) !== $page['id'] ||
        ($snapshot->kind ?? null) !== 'page' ||
        !($snapshot->node ?? null) instanceof stdClass ||
        !is_int($baseRevision) || $baseRevision < 0 ||
        !is_string($html)
    ) {
        throw new HttpError(400, '保存する内容の形が違います（tajushin の配布物の版が、' . basename(__FILE__) . ' の想定と違うかもしれません）。');
    }

    $dir = pages_dir($config);
    ensure_dir($dir, 0700);
    [$status, $json] = locked("{$dir}/{$page['id']}.lock", function () use ($config, $page, $snapshot, $baseRevision, $html): array {
        $path = snapshot_path($config, $page['id']);
        $saved = @file_get_contents($path);
        // 応答にはファイルの場所を入れない（data_dir は外に見せない）。場所はエラーログに書く
        $current = $saved === false
            ? null
            : decode_json($saved, new HttpError(500, '保存してある内容が壊れているため、保存できません（サーバのエラーログに場所を書きました）。'), "壊れた JSON: {$path}");
        $currentRevision = $current->revision ?? 0;
        if ($current !== null && $baseRevision !== $currentRevision) {
            return [409, $saved];
        }
        $revision = $baseRevision + 1;
        $snapshot->revision = $revision;
        $user = current_user();
        $now = date(DATE_ATOM);
        // 断片と公開ページを先に書く（JSON だけが新しくなり、公開ページが古いままになることのないように）
        ensure_dir(dirname($page['fragment']), 0755);
        write_atomic(
            $page['fragment'],
            "<!-- tajushin: 編集画面で保存して書き出した（ページ {$page['id']}・版 {$revision}）。手で直さず、編集画面で直す -->\n{$html}\n",
            0644,
        );
        // 断片を埋め込んだ公開ページを作り直す（static 版で足した。作れなければ、JSON を書かずに保存できなかったと返す）
        generate_pages($config);
        write_atomic($path, encode_json($snapshot), 0600);
        write_atomic(saved_info_path($config, $page['id']), encode_json(['user' => $user, 'time' => $now, 'revision' => $revision]), 0600);
        file_put_contents(
            "{$config['data_dir']}/save-log.jsonl",
            encode_json(['time' => $now, 'user' => $user, 'page' => $page['id'], 'revision' => $revision]) . "\n",
            FILE_APPEND | LOCK_EX,
        );
        return [200, encode_json(['revision' => $revision])];
    });
    respond_raw_json($status, $json);
}

/**
 * 画像を置く。?url= は公開する URL（media_url ＋ 公開パス）、本文は画像の中身。
 * すでに同じ URL に同じ中身があれば何もせず、別の中身があれば 409 で断る（上書きしない）
 */
function api_asset(array $config): never
{
    require_method('POST');
    $url = $_GET['url'] ?? '';
    $base = $config['media_url'];
    if (!is_string($url) || !str_starts_with($url, $base)) {
        throw new HttpError(400, "画像の URL が {$base} で始まっていません。");
    }
    $path = substr($url, strlen($base));
    if (strlen($path) > 200 || !preg_match(MEDIA_PATH, $path, $m)) {
        throw new HttpError(400, '公開パスには、英数字と . _ - の名前を / で区切ったもの（. で始めない）と、画像の拡張子を使ってください。');
    }
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > $config['max_image_bytes']) {
        throw new HttpError(413, '画像が大きすぎます。');
    }
    $data = (string)file_get_contents('php://input');
    if (strlen($data) > $config['max_image_bytes']) {
        throw new HttpError(413, '画像が大きすぎます。');
    }
    $type = image_type($data);
    if ($type === null) {
        throw new HttpError(415, '画像（PNG・JPEG・GIF・WebP・AVIF）ではありません。');
    }
    if (IMAGE_TYPES[strtolower($m[1])] !== $type) {
        throw new HttpError(400, '拡張子と、画像の中身の種類が合っていません。');
    }
    $hash = hash('sha256', $data);
    // 自動で決めた公開パス（中身の SHA-256）は、中身と合っているものだけを受け付ける（同じ URL は同じ中身を指すように）
    if (preg_match('/^[0-9a-f]{64}\./', basename($path)) && !str_starts_with(basename($path), $hash)) {
        throw new HttpError(400, '自動で決めた公開パスと、画像の中身が合っていません。');
    }

    ensure_dir($config['data_dir'], 0700);
    ensure_dir($config['media_dir'], 0755);
    $status = locked("{$config['data_dir']}/media.lock", function () use ($config, $path, $url, $hash, $data): int {
        $target = $config['media_dir'] . '/' . $path;
        // シンボリックリンク（フォルダ・ファイル）で、画像のフォルダの外に出ていないか。外のファイルを読んだり、外にフォルダを
        // 作ったりする前に確かめる。作った後にも、もう一度確かめる
        require_inside_dir($config['media_dir'], $target);
        if (is_file($target)) {
            if (hash_file('sha256', $target) !== $hash) {
                throw new HttpError(409, "{$url} には、すでに別の画像があります。別の公開パスにしてください。");
            }
            return 200;
        }
        ensure_dir(dirname($target), 0755);
        require_inside_dir($config['media_dir'], $target);
        write_atomic($target, $data, 0644);
        return 201;
    });
    respond_json($status, ['url' => $url]);
}

/**
 * path が root の中にあることを確かめる（シンボリックリンクをたどった先で比べる）。外なら 400 で断る。
 * path がまだ無ければ、いちばん近いある祖先で比べる（まだ無いファイル・フォルダは、これから root の中に作るもの）
 */
function require_inside_dir(string $root, string $path): void
{
    while (!file_exists($path) && dirname($path) !== $path) {
        $path = dirname($path);
    }
    $realRoot = realpath($root);
    $real = realpath($path);
    if ($realRoot === false || $real === false || ($real !== $realRoot && !str_starts_with($real, $realRoot . DIRECTORY_SEPARATOR))) {
        throw new HttpError(400, '画像のフォルダの外には置けません。');
    }
}

/** lockFile をロックしている間だけ fn を動かす（同じページの保存や、画像を置くのが重ならないように） */
function locked(string $lockFile, Closure $fn): mixed
{
    $lock = fopen($lockFile, 'c');
    if ($lock === false || !flock($lock, LOCK_EX)) {
        throw new HttpError(500, '書き込みの準備ができませんでした（data のフォルダに書き込めるか確かめてください）。');
    }
    try {
        return $fn();
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

/** 中身の先頭のバイトから、画像の種類を見分ける（fileinfo の拡張が無いサーバでも動くように、自分で見る） */
function image_type(string $data): ?string
{
    return match (true) {
        str_starts_with($data, "\x89PNG\r\n\x1a\n") => 'image/png',
        str_starts_with($data, "\xFF\xD8\xFF") => 'image/jpeg',
        str_starts_with($data, 'GIF87a'), str_starts_with($data, 'GIF89a') => 'image/gif',
        str_starts_with($data, 'RIFF') && substr($data, 8, 4) === 'WEBP' => 'image/webp',
        substr($data, 4, 4) === 'ftyp' && in_array(substr($data, 8, 4), ['avif', 'avis'], true) => 'image/avif',
        default => null,
    };
}

function pages_dir(array $config): string
{
    return $config['data_dir'] . '/pages';
}

function snapshot_path(array $config, string $id): string
{
    return pages_dir($config) . "/{$id}.json";
}

/** 最後に保存した人・時刻・版（ページの一覧に出す） */
function saved_info_path(array $config, string $id): string
{
    return pages_dir($config) . "/{$id}.saved.json";
}

// ───────────── 公開ページを作る（おみゆの市花火大会の static 版で足した） ─────────────

/**
 * 設定の generate の公開ページを、ひな形から作り直す。ひな形の印の間を、pages のその ID の断片に置き換える
 * （断片がまだ無いページは、ひな形の印の間の HTML のまま）。印は公開ページにも残す。
 * 作り直すのは 1 つずつにする（ロック）。そのときの断片をすべて読んでから書くので、2 つのページを同時に保存しても、
 * 後から作ったほうが、両方の新しい断片を使う
 */
function generate_pages(array $config): void
{
    if (($config['generate'] ?? []) === []) {
        return;
    }
    ensure_dir($config['data_dir'], 0700);
    locked("{$config['data_dir']}/generate.lock", function () use ($config): void {
        $fragments = [];
        foreach ($config['pages'] as $id => $page) {
            $fragment = @file_get_contents($page['fragment']);
            if ($fragment !== false) {
                $fragments[(string)$id] = $fragment;
            }
        }
        foreach ($config['generate'] as $output => $template) {
            $source = @file_get_contents($template);
            if ($source === false) {
                // 応答にはファイルの場所を入れない（公開ディレクトリの外の場所を見せない）。場所はエラーログに書く
                error_log(basename(__FILE__) . ": 公開ページのひな形を読めません: {$template}");
                throw new HttpError(500, '公開ページのひな形を読めないため、公開ページを作れませんでした（サーバのエラーログに場所を書きました）。');
            }
            $html = preg_replace_callback(
                GENERATE_MARK,
                fn (array $m): string => isset($fragments[$m[2]]) ? "{$m[1]}\n{$fragments[$m[2]]}{$m[4]}" : $m[0],
                $source,
            );
            if ($html === null) {
                throw new HttpError(500, '公開ページのひな形の印を読めませんでした。');
            }
            write_atomic($output, $html, 0644);
        }
    });
}

/** 公開ページが無いか、ひな形より古ければ作り直す（置いた直後・ひな形を直して置き直したとき・公開ページを消したとき） */
function generate_pages_if_stale(array $config): void
{
    foreach ($config['generate'] ?? [] as $output => $template) {
        $outputTime = @filemtime($output);
        $templateTime = @filemtime($template);
        if ($outputTime === false || ($templateTime !== false && $templateTime > $outputTime)) {
            generate_pages($config);
            return;
        }
    }
}

// ───────────── 画面 ─────────────

function handle_page(array $config): never
{
    $action = $_GET['action'] ?? null;
    if ($config['users'] === []) {
        setup_page($action === 'hash');
    }
    if ($action === 'login') {
        login($config);
    }
    if ($action === 'logout') {
        require_form_post();
        $_SESSION = [];
        session_regenerate_id(true);
        redirect(self_url());
    }
    if (current_user() === null) {
        login_page(null);
    }
    if (isset($_GET['page'])) {
        editor_page($config, requested_page($config));
    }
    pages_page($config);
}

function login(array $config): never
{
    require_form_post();
    $ip = $_SERVER['REMOTE_ADDR'] ?? '';
    // 照合する前に、失敗として数えておく（数を確かめるのと同じロックの中で）。照合は遅いので、確かめてから記録するまでの間に
    // 同時に送られた要求が、どれも「まだ失敗が少ない」と見て照合まで進むのを防ぐ。合っていたら、下で記録を消す
    $locked = with_login_failures($config, function (array &$all) use ($ip, $config): bool {
        if (count($all[$ip] ?? []) >= $config['login_max_failures']) {
            return true;
        }
        $all[$ip][] = time();
        return false;
    });
    if ($locked) {
        login_page('ログインの失敗が続いたため、しばらく受け付けません。時間をおいてから、もう一度ログインしてください。');
    }
    $user = (string)($_POST['user'] ?? '');
    $hash = $config['users'][$user] ?? null;
    // 無い ID でも照合に同じだけ時間をかける（ID があるかどうかを、応答の速さから知られないように）
    $ok = password_verify((string)($_POST['password'] ?? ''), $hash ?? DUMMY_HASH) && $hash !== null;
    if (!$ok) {
        login_page('ID かパスワードが違います。');
    }
    with_login_failures($config, function (array &$all) use ($ip): void {
        unset($all[$ip]);
    });
    // セッション固定を防ぐ。ログインし直したら、CSRF のトークンも変える
    session_regenerate_id(true);
    $_SESSION['user'] = $user;
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
    redirect(self_url());
}

/**
 * ログインの失敗の記録（data/login-failures.json。IP アドレス → 失敗した時刻）を、ロックして読み書きする。
 * login_lock_seconds より古い失敗は捨てる
 */
function with_login_failures(array $config, Closure $update): mixed
{
    $dir = $config['data_dir'];
    ensure_dir($dir, 0700);
    return locked("{$dir}/login-failures.lock", function () use ($config, $dir, $update): mixed {
        $file = "{$dir}/login-failures.json";
        $all = json_decode((string)@file_get_contents($file), true) ?: [];
        $since = time() - $config['login_lock_seconds'];
        foreach ($all as $ip => $times) {
            $all[$ip] = array_values(array_filter($times, fn (int $t): bool => $t > $since));
            if ($all[$ip] === []) {
                unset($all[$ip]);
            }
        }
        $result = $update($all);
        write_atomic($file, encode_json((object)$all), 0600);
        return $result;
    });
}

/** 編集する人がまだいないときの画面。ID とパスワードから、config.php の users に書く行を作る（保存はしない） */
function setup_page(bool $submitted): never
{
    $result = '';
    $error = '';
    if ($submitted) {
        require_form_post();
        $user = (string)($_POST['user'] ?? '');
        $password = (string)($_POST['password'] ?? '');
        if (!preg_match(USER_ID, $user)) {
            $error = 'ID は、英数字と . _ - で 64 文字までにしてください。';
        } elseif (preg_match_all('/./us', $password) < PASSWORD_MIN_LENGTH) { // 文字数（mbstring の無いサーバでも数えられるように）
            $error = 'パスワードは ' . PASSWORD_MIN_LENGTH . ' 文字以上にしてください。';
        } else {
            $line = var_export($user, true) . ' => ' . var_export(password_hash($password, PASSWORD_DEFAULT), true) . ',';
            $result = '<p>次の行を、config.php の <code>users</code> に足してください。足すと、この画面は出なくなり、ログインの画面になります。</p>'
                . '<pre class="line">' . h($line) . '</pre>';
        }
    }
    render_page('編集する人を足す', https_warning()
        . '<p>編集できる人が、まだ設定されていません。ID とパスワードを入れると、config.php に書く行を作ります（ここでは保存しません）。</p>'
        . ($error !== '' ? '<p class="error">' . h($error) . '</p>' : '')
        . $result
        . '<form method="post" action="' . h(self_url()) . '?action=hash">'
        . csrf_field()
        . '<label>ID <input name="user" required autocomplete="username" pattern="[A-Za-z0-9._\-]{1,64}"></label>'
        . '<label>パスワード（' . PASSWORD_MIN_LENGTH . ' 文字以上） <input name="password" type="password" required minlength="' . PASSWORD_MIN_LENGTH . '" autocomplete="new-password"></label>'
        . '<button>行を作る</button></form>');
}

function login_page(?string $error): never
{
    if ($error !== null) {
        http_response_code(401);
    }
    render_page('ログイン', https_warning()
        . ($error !== null ? '<p class="error">' . h($error) . '</p>' : '')
        . '<form method="post" action="' . h(self_url()) . '?action=login">'
        . csrf_field()
        . '<label>ID <input name="user" required autocomplete="username"></label>'
        . '<label>パスワード <input name="password" type="password" required autocomplete="current-password"></label>'
        . '<button>ログイン</button></form>');
}

/** 編集できるページの一覧 */
function pages_page(array $config): never
{
    // 置いた直後・ひな形を直して置き直したときは、ここで公開ページを作る（static 版で足した）
    generate_pages_if_stale($config);
    $items = '';
    foreach ($config['pages'] as $id => $page) {
        $saved = json_decode((string)@file_get_contents(saved_info_path($config, $id)), true);
        $note = is_array($saved)
            ? '最後に保存: ' . h((string)$saved['user']) . '（' . h((new DateTimeImmutable((string)$saved['time']))->format('Y-m-d H:i')) . '・版 ' . (int)$saved['revision'] . '）'
            : 'まだ保存していません';
        $items .= '<li><a href="' . h(self_url() . '?page=' . rawurlencode((string)$id)) . '">' . h($page['label']) . '</a>'
            . ' <small>' . $note . '</small></li>';
    }
    render_page('編集するページ', https_warning()
        . '<p>' . h(current_user()) . ' でログインしています。</p>'
        . "<ul class=\"pages\">{$items}</ul>"
        . '<form method="post" action="' . h(self_url()) . '?action=logout">' . csrf_field() . '<button>ログアウト</button></form>');
}

/** 編集画面。tajushin の配布物と editor.js を読み、この PHP の API（boot の api）を保存先にして mountEditor を開く */
function editor_page(array $config, array $page): never
{
    // プレビューは公開ページを読むので、無ければ先に作る（static 版で足した）
    generate_pages_if_stale($config);
    $boot = [
        'page' => $page['id'],
        'preview' => $page['preview'],
        'mediaUrl' => $config['media_url'],
        'api' => self_url(),
        'csrf' => $_SESSION['csrf'],
    ];
    // JSON を <script> の中に入れるので、< > & ' " を \u で書く（</script> で抜け出させない）
    $json = json_encode($boot, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    $head = (string)file_get_contents(__DIR__ . '/tajushin-head.html');
    $title = h($page['label']);
    // 相対の URL にしない（/tajushin.php/?page=… のように開かれると、/tajushin.php/editor.js を読みにいく）
    $editorJs = h(self_dir() . 'editor.js');
    echo <<<HTML
    <!doctype html>
    <html lang="ja">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>編集: {$title}</title>
        {$head}
        <script type="application/json" id="tajushin-edit">{$json}</script>
        <script type="module" src="{$editorJs}"></script>
      </head>
      <body>
        <div id="editor"></div>
      </body>
    </html>
    HTML;
    exit;
}

function https_warning(): string
{
    $host = host_without_port($_SERVER['HTTP_HOST'] ?? '');
    if (is_https() || in_array($host, ['localhost', '127.0.0.1', '[::1]'], true)) {
        return '';
    }
    return '<p class="error">HTTPS で開いていません。パスワードと編集の内容が暗号化されずに送られます。HTTPS の URL で開いてください。</p>';
}

function csrf_field(): string
{
    return '<input type="hidden" name="csrf" value="' . h($_SESSION['csrf']) . '">';
}

function render_page(string $title, string $body): never
{
    $t = h($title);
    echo <<<HTML
    <!doctype html>
    <html lang="ja">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{$t} | tajushin</title>
        <style>
          body { font: 15px/1.7 system-ui, sans-serif; color: #1f2328; max-width: 36rem; margin: 3rem auto; padding: 0 1rem; }
          h1 { font-size: 1.3rem; }
          form { display: grid; gap: 0.8rem; margin: 1.2rem 0; }
          label { display: grid; gap: 0.2rem; }
          input { font: inherit; padding: 0.4rem 0.6rem; border: 1px solid #d0d7de; border-radius: 6px; }
          button { font: inherit; padding: 0.4rem 1rem; justify-self: start; border: 1px solid #1f883d; border-radius: 6px; background: #1f883d; color: #fff; cursor: pointer; }
          .error { color: #b42318; background: #fef3f2; padding: 0.6rem 0.8rem; border-radius: 6px; }
          .line { background: #f6f8fa; padding: 0.8rem; border-radius: 6px; overflow-x: auto; }
          .pages small { color: #6b7280; }
        </style>
      </head>
      <body>
        <h1>{$t}</h1>
        {$body}
      </body>
    </html>
    HTML;
    exit;
}

// ───────────── 小さな道具 ─────────────

function h(string $s): string
{
    return htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function redirect(string $url): never
{
    header('Location: ' . $url, true, 303);
    exit;
}

/**
 * JSON を読む。読めなければ error を投げる（log があれば、その文と理由をエラーログに書く）。連想配列ではなくオブジェクトで読む
 * （連想配列にすると、空のオブジェクト {} が [] になり、保存し直したときに内容が変わる）
 */
function decode_json(string $json, HttpError $error, ?string $log = null): mixed
{
    try {
        return json_decode($json, false, 512, JSON_THROW_ON_ERROR);
    } catch (JsonException $e) {
        if ($log !== null) {
            error_log(basename(__FILE__) . ": {$log}（{$e->getMessage()}）");
        }
        throw $error;
    }
}

function encode_json(mixed $value): string
{
    return json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION | JSON_THROW_ON_ERROR);
}

function respond_json(int $status, mixed $body): never
{
    respond_raw_json($status, encode_json($body));
}

function respond_raw_json(int $status, string $json): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo $json;
    exit;
}

function ensure_dir(string $dir, int $mode): void
{
    if (!is_dir($dir) && !@mkdir($dir, $mode, true) && !is_dir($dir)) {
        throw new HttpError(500, "フォルダを作れませんでした: {$dir}");
    }
}

/** 一時ファイルに書いてから置き換える（書いている途中のファイルを、公開ページや次の読み込みが読まないように） */
function write_atomic(string $path, string $data, int $mode): void
{
    $tmp = dirname($path) . '/.' . basename($path) . '.' . bin2hex(random_bytes(6)) . '.tmp';
    if (file_put_contents($tmp, $data) !== strlen($data) || !chmod($tmp, $mode) || !rename($tmp, $path)) {
        @unlink($tmp);
        throw new HttpError(500, "書き込めませんでした: {$path}");
    }
}
