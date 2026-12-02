/**
 * 編集画面は secure context（HTTPS か localhost）でだけ開く。secure context でないと、ブロックの ID（crypto.randomUUID）と、
 * 画像の公開パスを中身から決める SHA-256（crypto.subtle）が使えず、編集の途中で分かりにくい例外になる。
 * 編集画面はパスワードや編集の内容を送る場所でもあるので、HTTP で開くことは受けない（docs/guide/open-editor.md）。
 * isSecureContext が無い環境（Node.js でのテストなど）では確かめない
 */
export function assertSecureContext(scope: { isSecureContext?: boolean; location?: { origin?: string } } = globalThis): void {
  if (scope.isSecureContext !== false) return;
  const origin = scope.location?.origin ?? "このページ";
  throw new Error(
    `tajushin の編集画面は、HTTPS か localhost のページでだけ開けます（${origin} は secure context ではありません）。` +
      "HTTP のままでは、ブロックの ID と画像の公開パスを作れません。",
  );
}
