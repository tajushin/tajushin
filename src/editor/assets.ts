import type { Node as TjNode, Registry, RootSnapshot } from "../core/index";
import type { AssetDriver, AssetNaming } from "../storage/index";

// 編集中に選んだ画像（アセット）の置き場。保存するまではブラウザのメモリに置き、props の値には
// その仮の URL（blob: の URL）を入れる。保存するときに、木の中で使っているものだけを AssetDriver に渡し、
// 保存するデータの中の仮の URL を公開する URL に置き換える

/** 選べる画像の種類の既定（ImageProp の accept）。SVG はスクリプトを持てるので、既定では受けない */
export const DEFAULT_IMAGE_ACCEPT = "image/png,image/jpeg,image/gif,image/webp,image/avif";

const EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/svg+xml": "svg",
};

/** 指定する公開パス（baseUrl より後ろ）。"/" で区切った、英数字と . _ - の名前 */
const PATH = /^[A-Za-z0-9][A-Za-z0-9._-]*(?:\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/;

interface Pending {
  file: Blob;
  /** 指定した公開パス（baseUrl より後ろ）。空なら自動で決める（naming が "manual" なら保存できない） */
  path: string;
  /** 公開した URL。公開した後は公開パスを変えられない */
  published?: string;
  /** 中身の SHA-256。保存し直すたびに計算しないよう、初めて求めたときに控える */
  hash?: Promise<string>;
}

export class PendingAssets {
  readonly #registry: Registry;
  readonly #driver: AssetDriver;
  /** 仮の URL → 選んだファイル */
  readonly #pending = new Map<string, Pending>();
  #version = 0;

  constructor(registry: Registry, driver: AssetDriver) {
    this.#registry = registry;
    this.#driver = driver;
  }

  get naming(): AssetNaming {
    return this.#driver.naming ?? "auto";
  }

  get baseUrl(): string {
    return this.#driver.baseUrl;
  }

  /** ファイルをメモリに置き、props に入れる仮の URL を返す。公開パスを指定する方式なら、ファイル名を初めの値にする */
  add(file: Blob): string {
    const url = URL.createObjectURL(file);
    const path = this.naming === "manual" && file instanceof File ? suggestPath(file) : "";
    this.#pending.set(url, { file, path });
    this.#version++;
    return url;
  }

  /** ファイルを足すたびに増える。プレビューに送り直すかを決めるのに使う */
  get version(): number {
    return this.#version;
  }

  /** 仮の URL の画像の、指定した公開パスと、公開した URL */
  info(url: string): { path: string; published?: string } | undefined {
    const pending = this.#pending.get(url);
    return pending && { path: pending.path, published: pending.published };
  }

  /** 公開パスを指定する（公開する前だけ）。空にすると自動で決める */
  setPath(url: string, path: string): void {
    const pending = this.#pending.get(url);
    if (pending && !pending.published) pending.path = path.trim();
  }

  /** 指定した公開パスの誤り。問題なければ null */
  checkPath(path: string): string | null {
    const trimmed = path.trim();
    if (!trimmed) return this.naming === "manual" ? "公開パスを入れてください" : null;
    if (this.naming === "auto") return null;
    // 各区切りは英数字で始まるので、"." や ".." の区切りもここで弾かれる
    if (!PATH.test(trimmed)) {
      return "英数字と . _ - を \"/\" で区切った名前にしてください";
    }
    return null;
  }

  /** 仮の URL と中身。プレビューに送る（別のオリジンのプレビューでは仮の URL を読めないので、中身から作り直してもらう） */
  files(): Record<string, Blob> {
    return Object.fromEntries([...this.#pending].map(([url, p]) => [url, p.file]));
  }

  /**
   * 保存するデータ（session.snapshot() の写し）の中で使っている仮の URL を、公開する URL に置き換える。
   * まだ公開していないファイルは AssetDriver に渡す。undo などで使わなくなったファイルは渡さない
   */
  async publish(snapshot: RootSnapshot): Promise<void> {
    const uses: { props: TjNode["props"]; key: string; pending: Pending }[] = [];
    /** ページの中で、保存済みの画像が使っている公開 URL */
    const inPage = new Set<string>();
    const walk = (node: TjNode): void => {
      for (const [key, spec] of Object.entries(this.#registry.get(node.type)?.props ?? {})) {
        const value = node.props[key];
        if (spec.kind !== "image" || typeof value !== "string" || !value) continue;
        const pending = this.#pending.get(value);
        if (pending) uses.push({ props: node.props, key, pending });
        else inPage.add(value);
      }
      for (const children of Object.values(node.slots ?? {})) children.forEach(walk);
    };
    walk(snapshot.node);

    // 先にすべての公開する URL を決め、誤りと重なりを調べてから送る（途中まで送って止まらないように）
    const groups = new Map<string, Pending[]>();
    for (const pending of new Set(uses.map((u) => u.pending))) {
      const publicUrl = await this.#publicUrl(pending);
      groups.set(publicUrl, [...(groups.get(publicUrl) ?? []), pending]);
    }
    for (const [publicUrl, group] of groups) {
      // 自動で決めた URL は中身から決まるので重ならない。指定した公開パスだけを調べる
      if (group.every((p) => p.published || !this.#specified(p))) continue;
      if (inPage.has(publicUrl)) {
        throw new Error(`ページのほかの画像が使っている公開パスです: ${publicUrl}`);
      }
      // 同じ画像を 2 つのブロックで選んだときは、別のファイルでも中身が同じなら 1 つにまとめる
      if (group.length > 1 && new Set(await Promise.all(group.map((p) => this.#hash(p)))).size > 1) {
        throw new Error(`同じ公開パスが 2 つの画像に指定されています: ${publicUrl}`);
      }
    }
    // 1 つが失敗しても、ほかの送信は終わるまで待つ（公開できた分を控えておくため）
    const results = await Promise.allSettled(
      [...groups].map(async ([publicUrl, group]) => {
        if (!group.some((p) => p.published)) await this.#driver.put(publicUrl, group[0]!.file);
        for (const p of group) p.published = publicUrl;
      }),
    );
    const failed = results.find((r) => r.status === "rejected");
    if (failed) throw failed.reason;
    for (const use of uses) use.props[use.key] = use.pending.published!;
  }

  #hash(pending: Pending): Promise<string> {
    return (pending.hash ??= sha256(pending.file));
  }

  /** 公開パスを指定した画像か（auto では指定を使わない） */
  #specified(pending: Pending): boolean {
    return this.naming !== "auto" && pending.path !== "";
  }

  async #publicUrl(pending: Pending): Promise<string> {
    if (pending.published) return pending.published;
    const error = this.checkPath(pending.path);
    if (error) throw new Error(error);
    if (this.#specified(pending)) {
      // 拡張子を書かなければ、ファイルの種類から足す
      const last = pending.path.split("/").at(-1)!;
      return this.baseUrl + (last.includes(".") ? pending.path : `${pending.path}.${extension(pending.file)}`);
    }
    return `${this.baseUrl}${await this.#hash(pending)}.${extension(pending.file)}`;
  }

  /** 仮の URL を手放す（Editor を閉じたとき） */
  destroy(): void {
    for (const url of this.#pending.keys()) URL.revokeObjectURL(url);
    this.#pending.clear();
  }
}

/**
 * ファイル名から公開パスの初めの値を作る（使えない文字は "-" にする）。
 * 名前に英字が残らないとき（"写真.jpg" など）は、ほかの画像とぶつかりやすいので空にして、入れてもらう
 */
function suggestPath(file: File): string {
  const dot = file.name.lastIndexOf(".");
  const stem = (dot > 0 ? file.name.slice(0, dot) : file.name)
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[._-]+|[._-]+$/g, "");
  if (!/[A-Za-z]/.test(stem)) return "";
  const ext = dot > 0 ? file.name.slice(dot + 1).replace(/[^A-Za-z0-9]/g, "").toLowerCase() : "";
  return ext ? `${stem}.${ext}` : stem;
}

async function sha256(data: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await data.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function extension(file: Blob): string {
  const known = EXTENSIONS[file.type];
  if (known) return known;
  const name = file instanceof File ? /\.([A-Za-z0-9]{1,8})$/.exec(file.name)?.[1] : undefined;
  return name?.toLowerCase() ?? "bin";
}
