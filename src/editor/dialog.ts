// 確認・お知らせのダイアログ。window.confirm()・window.alert() の代わりに <dialog> を showModal() で出す。
// 見た目はダイアログ自身の Shadow DOM の CSS で付けるので、置いた先（サイトのページ・Editor）の CSS と互いに干渉しない

interface DialogBaseOptions {
  /** 見出し。何を確かめるか・何が起きたかを短く */
  title: string;
  /** 本文 */
  message?: string;
  /** ダイアログを置く要素。既定は document.body（showModal なので、どこに置いても最前面に出る） */
  parent?: ParentNode;
}

export interface ConfirmDialogOptions extends DialogBaseOptions {
  /** 続けるボタンの文言。既定は「OK」 */
  confirmLabel?: string;
  /** やめるボタンの文言。既定は「キャンセル」 */
  cancelLabel?: string;
  /** 取り消せない操作（破棄・削除など）。続けるボタンを赤にし、最初のフォーカスをやめるボタンに置く */
  danger?: boolean;
}

export interface AlertDialogOptions extends DialogBaseOptions {
  /** 閉じるボタンの文言。既定は「OK」 */
  okLabel?: string;
  /** エラーの知らせ。見出しを赤にする */
  error?: boolean;
}

/**
 * 確認のダイアログを出し、続けるなら true、やめるなら false で解決する。
 * Esc・枠の外のクリック・やめるボタンは、どれも「やめる」として扱う
 */
export async function confirmDialog(options: ConfirmDialogOptions): Promise<boolean> {
  const cancel = button(options.cancelLabel ?? "キャンセル", "cancel", "secondary");
  const confirm = button(options.confirmLabel ?? "OK", "confirm", options.danger ? "danger" : "primary");
  // 取り消せない操作では、Enter をうっかり押しても続かないよう、やめる側に最初のフォーカスを置く
  (options.danger ? cancel : confirm).autofocus = true;
  return (await showDialog(options, [cancel, confirm])) === "confirm";
}

/** お知らせのダイアログを出し、閉じたら解決する。Esc・枠の外のクリックでも閉じる */
export async function alertDialog(options: AlertDialogOptions): Promise<void> {
  const ok = button(options.okLabel ?? "OK", "ok", "primary");
  ok.autofocus = true;
  await showDialog(options, [ok], options.error ? "error" : undefined);
}

/** ダイアログを出し、押されたボタンの value で解決する（Esc・枠の外のクリックは "cancel"） */
function showDialog(options: DialogBaseOptions, buttons: HTMLButtonElement[], variant?: string): Promise<string> {
  const host = document.createElement("tajushin-dialog");
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = DIALOG_CSS;

  const dialog = document.createElement("dialog");
  if (variant) dialog.className = variant;
  dialog.setAttribute("aria-labelledby", "title");
  const form = document.createElement("form");
  form.method = "dialog";
  form.append(Object.assign(document.createElement("h2"), { id: "title", textContent: options.title }));
  if (options.message) {
    dialog.setAttribute("aria-describedby", "message");
    form.append(Object.assign(document.createElement("p"), { id: "message", textContent: options.message }));
  }
  const actions = document.createElement("div");
  actions.className = "actions";
  actions.append(...buttons);
  form.append(actions);
  dialog.append(form);
  shadow.append(style, dialog);
  (options.parent ?? document.body).append(host);

  return new Promise((resolve) => {
    // 枠の外（::backdrop）のクリックは、dialog 自身へのクリックとして届く
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog) dialog.close("cancel");
    });
    dialog.addEventListener(
      "close",
      () => {
        host.remove();
        resolve(dialog.returnValue || "cancel");
      },
      { once: true },
    );
    dialog.showModal();
  });
}

function button(label: string, value: string, variant: string): HTMLButtonElement {
  return Object.assign(document.createElement("button"), { textContent: label, value, className: variant });
}

const DIALOG_CSS = `
  :host { all: initial; }
  dialog {
    box-sizing: border-box;
    width: min(420px, calc(100vw - 32px));
    margin: auto;
    padding: 0;
    border: 1px solid #d1d9e0;
    border-radius: 12px;
    background: #fff;
    color: #1f2328;
    font: 14px/1.6 system-ui, -apple-system, "Segoe UI", "Hiragino Sans", "Noto Sans JP", sans-serif;
    box-shadow: 0 1px 3px rgb(31 35 40 / 0.12), 0 16px 48px rgb(31 35 40 / 0.24);
  }
  dialog[open] { animation: dialog-in 160ms cubic-bezier(0.2, 0.8, 0.2, 1); }
  dialog::backdrop {
    background: rgb(31 35 40 / 0.45);
    backdrop-filter: blur(2px);
  }
  dialog[open]::backdrop { animation: backdrop-in 160ms ease-out; }
  form { padding: 20px 20px 16px; }
  h2 { margin: 0 0 8px; font-size: 16px; font-weight: 600; line-height: 1.4; }
  p { margin: 0; color: #59636e; white-space: pre-wrap; overflow-wrap: anywhere; }
  .error h2 { color: #cf222e; }
  .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 20px; }
  button {
    padding: 6px 14px;
    border: 1px solid #d1d9e0;
    border-radius: 6px;
    background: #f6f8fa;
    color: #1f2328;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  button:hover { background: #eff2f5; }
  button:focus-visible { outline: 2px solid #0969da; outline-offset: 2px; }
  .primary { border-color: #1f883d; background: #1f883d; color: #fff; }
  .primary:hover { background: #1c8139; }
  .danger { border-color: #cf222e; background: #cf222e; color: #fff; }
  .danger:hover { background: #a40e26; }
  .danger:focus-visible { outline-color: #cf222e; }
  @keyframes dialog-in {
    from { opacity: 0; transform: translateY(8px) scale(0.98); }
  }
  @keyframes backdrop-in {
    from { opacity: 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    dialog[open], dialog[open]::backdrop { animation: none; }
  }
`;
