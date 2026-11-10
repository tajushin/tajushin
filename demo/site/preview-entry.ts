import { startPreview } from "./preview";

// テンプレートが読み込む、Preview Agent の入口。
// URL のテンプレートは <script> で直接読み込み、HTML で渡すテンプレートには Editor が <script> として足す

/** このスクリプトの URL（ビルド後はハッシュ付きのファイル名になるので、実行時に求める） */
export const PREVIEW_SCRIPT_URL = import.meta.url;

// 管理画面が URL を知るために読み込んだときは起動しない
if (window.parent !== window) {
  startPreview().catch((err: unknown) => console.error(err));
}
