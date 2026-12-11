# tajushin への貢献

Issue と Pull Request を受け付けている。ドキュメント・コードのコメント・例外のメッセージは日本語で書いている
（最初は国内の利用者に向けるため）。

脆弱性は Issue に書かず、[SECURITY.md](SECURITY.md) のとおりに非公開で知らせてほしい。

## 開発の準備

README の「開発」のとおり。

```sh
npm install
npm --prefix tools/vue-tsc install   # Vue の部品（.vue）の型検査に使う vue-tsc（npm run check が使う）
npm --prefix tools/svelte-check install   # Svelte の部品（.svelte）の型検査に使う svelte-check（npm run check が使う）
npm run dev      # http://localhost:5173/
```

## Pull Request を出す前に

- `npm run check`（型の検査とテスト）が通ること
- 振る舞いを変えたら、テストを足す。使い方が変わるなら `docs/` の該当するページも直す
  （AI エージェントが読む組み込みの手引き `docs/public/llms-full.txt` に書いてあることなら、そこも）
- 契約のテスト（`src/contract/`）が落ちたら、[版と互換性](docs/guide/compatibility.md)に照らして、壊す変更かを確かめる。
  保存した内容の見本（`src/contract/fixtures/tajushin-1.json`）は書き換えない
- 使う人に見える変更なら、`CHANGELOG.md` に書く（下の「変更の記録」）
- すべてのコミットに `Signed-off-by` を付ける（下の「DCO」）

## 変更の記録

使う人に見える変更（公開の API・振る舞い・ドキュメントに書いた class 名と CSS の変数・書き出す HTML・対応する環境）は、
同じ Pull Request で `CHANGELOG.md` のいちばん上の「未公開」の節に書く。中の作りだけの変更・テスト・ドキュメントの直しは書かない。

節の中は、次の見出しで分け、この順に並べる。当てはまる変更が無い見出しは書かない。

- **壊す変更** … 壊す版でだけ入れる変更（[版と互換性](docs/guide/compatibility.md)）。何が変わり、どう移ればよいかと、
  書き出した HTML の書き出し直しが要るかを書く
- **安全に関わる直し** … 脆弱性の直し。公表した GitHub の Security Advisory を示す
- **足したもの**
- **直したもの**
- **experimental のもの** … `tajushin/react`・`tajushin/svelte` など、experimental のものの変更（壊す変更も、ここに書く）

1 項目に 1 つの変更を、使う人から見て何が変わるかで書く。Pull Request があれば、番号を添える。

## DCO（Developer Certificate of Origin）

外からの貢献は [DCO 1.1](https://developercertificate.org/) で受ける。署名する形の CLA（貢献者ライセンス契約）は求めない。
DCO を求めるのは、リポジトリを公開した後の Pull Request から。公開より前のコミットは作者が 1 人で書いたもので、`Signed-off-by` は付いていない。

DCO は、コミットの内容について次のことを宣言するもの（要約。正式な内容は原文）。

- 自分で書いたものか、オープンソースのライセンスで出してよいものを元にしたものか、
  そう宣言した人から受け取ったものであり、このリポジトリのライセンス（MIT）で出してよいこと
- 貢献と、その記録（`Signed-off-by` の名前とメールを含む）が公開され、ずっと残ること

各コミットの末尾に、DCO に同意したしるしとして `Signed-off-by` を付ける。

```sh
git commit -s
```

`-s` を付けると、git の `user.name`・`user.email` から次の 1 行が足される。

```text
Signed-off-by: 名前 <メール>
```

- 名前は実名でなくてよい。GitHub のユーザー名など、ふだん使っている名前でよい。匿名や、その場限りの名前は受けない
- メールは公開されて残る。GitHub の noreply のアドレス（`ID+ユーザー名@users.noreply.github.com`）でもよい
- `Signed-off-by` の名前とメールは、コミットの作者と同じにする（`git commit -s` は同じ設定から付けるので、そのままで同じになる）
- 他の人が書いたものを含めるときは、その人の `Signed-off-by` も残し、自分のものを足す

### 付け忘れたとき

```sh
# 直前のコミットに付ける
git commit --amend -s --no-edit

# Pull Request のコミットにまとめて付ける（<base> は Pull Request を向けるブランチ）
git rebase --signoff <base>

git push --force-with-lease
```
