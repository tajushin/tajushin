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
  const danger = options.danger === true;
  const choice = await choiceDialog({
    ...options,
    choices: [
      // 取り消せない操作では、Enter をうっかり押しても続かないよう、やめる側に最初のフォーカスを置く
      { value: "cancel", label: options.cancelLabel ?? "キャンセル", autofocus: danger },
      { value: "confirm", label: options.confirmLabel ?? "OK", variant: danger ? "danger" : "primary", autofocus: !danger },
    ],
  });
  return choice === "confirm";
}

/** 選択のダイアログ（choiceDialog）のボタン 1 つ */
export interface DialogChoice<T extends string> {
  /** 押したときに解決する値。"cancel" は、Esc・枠の外のクリックと同じ扱い */
  value: T;
  label: string;
  /** 見た目。primary は瑠璃、danger は赤（取り消せない操作）。既定は secondary */
  variant?: "primary" | "danger" | "secondary";
  /** ほかのボタンから離して、左に置く（破棄など、うっかり押したくないもの） */
  apart?: boolean;
  /** 最初のフォーカスを置く（どれにも無ければ、最後のボタン） */
  autofocus?: boolean;
}

/**
 * ボタンを並べた選択のダイアログを出し、押したボタンの value で解決する。Esc・枠の外のクリックは "cancel"。
 * Editor が閉じるときの確認（保存して閉じる・破棄して閉じる・編集を続ける）に使う。サイトにはまだ公開しない（CORE_DESIGN.md 13.2.3）
 */
export async function choiceDialog<T extends string>(
  options: DialogBaseOptions & { choices: readonly DialogChoice<T>[] },
): Promise<T | "cancel"> {
  const buttons = options.choices.map((choice) => {
    const b = button(choice.label, choice.value, choice.variant ?? "secondary");
    if (choice.apart) b.classList.add("apart");
    if (choice.autofocus) b.autofocus = true;
    return b;
  });
  if (!buttons.some((b) => b.autofocus)) buttons.at(-1)!.autofocus = true;
  // ボタンが 3 つ以上なら、1 行に並ぶよう広くする
  return (await showDialog(options, buttons, buttons.length > 2 ? "wide" : undefined)) as T | "cancel";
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
    border: 1px solid #d6d5e6;
    border-radius: 12px;
    background: #fff;
    color: #1c1f33;
    font: 14px/1.6 system-ui, -apple-system, "Segoe UI", "Hiragino Sans", "Noto Sans JP", sans-serif;
    box-shadow: 0 1px 3px rgb(16 20 48 / 0.12), 0 16px 48px rgb(16 20 48 / 0.24);
  }
  dialog.wide { width: min(500px, calc(100vw - 32px)); }
  dialog[open] { animation: dialog-in 160ms cubic-bezier(0.2, 0.8, 0.2, 1); }
  dialog::backdrop {
    background: rgb(16 20 48 / 0.45);
    backdrop-filter: blur(2px);
  }
  dialog[open]::backdrop { animation: backdrop-in 160ms ease-out; }
  form { padding: 20px 20px 16px; }
  h2 { margin: 0 0 8px; font-size: 16px; font-weight: 600; line-height: 1.4; }
  p { margin: 0; color: #5a5f78; white-space: pre-wrap; overflow-wrap: anywhere; }
  .error h2 { color: #cf222e; }
  /* ボタンが多くて入らなければ折り返す。離して置くもの（.apart）は左に寄せる */
  .actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 20px; }
  .actions .apart { margin-right: auto; }
  button {
    padding: 6px 14px;
    border: 1px solid #d6d5e6;
    border-radius: 6px;
    background: #f7f6fb;
    color: #1c1f33;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  button:hover { background: #eeedf6; }
  button:focus-visible { outline: 2px solid #4a36c8; outline-offset: 2px; }
  .primary { border-color: #4a36c8; background: #4a36c8; color: #fff; }
  .primary:hover { background: #3d2cb0; }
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
