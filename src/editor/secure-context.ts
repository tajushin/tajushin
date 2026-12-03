/**
 * 編集画面は secure context（HTTPS か localhost）でだけ開く。編集画面はパスワードや編集の内容を送る場所なので、
 * HTTP で開くことは受けない（docs/guide/open-editor.md）。画像の公開パスを中身から決める SHA-256（crypto.subtle）も
 * secure context でしか使えず、HTTP のままでは画像を保存するところで分かりにくい例外になる。
 * isSecureContext が無い環境（Node.js でのテストなど）では確かめない
 */
export function assertSecureContext(scope: { isSecureContext?: boolean; location?: { origin?: string } } = globalThis): void {
  if (scope.isSecureContext !== false) return;
  const origin = scope.location?.origin ?? "このページ";
  throw new Error(
    `tajushin の編集画面は、HTTPS か localhost のページでだけ開けます（${origin} は secure context ではありません）。` +
      "HTTP のままでは、編集の内容が暗号化されずに送られ、画像の公開パスも作れません。",
  );
}
