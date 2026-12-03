## E2E テスト

`./e2e/e2e-cli.sh` で Playwright を走らせる。`run` は起動中の dev サーバーを、`check` はコミットの
スナップショットから作った dist をテストする。

テストは同時に 1 本しか走らない。`check` の最中に `run` か `ui` を始めると、`check` は中断される。

`run --build` は作業ツリーの `dist/` を作り直す（写して使う例の `dist/tajushin-php/` も消え、`docker/rental-server/` が配信できなくなる）。
build モードで確かめたいときは `check` を使う。

`check` は、開発サーバの compose（`docker/e2e-app/`）が作るネットワークと依存の volume を使うが、自分では作らない。
clone した直後や `docker compose -f docker/e2e-app/compose.yml down -v` の後は、先に `./e2e/e2e-cli.sh run` を 1 回流す
（`check` のログに `declared as external, but could not be found` が出たら、これが原因）。

### 変更を確かめるとき

dev モードで、変更に関係する spec だけを同期で走らせる。全件は同期で走らせない。

```bash
./e2e/e2e-cli.sh run <spec>
./e2e/e2e-cli.sh run -- --grep @smoke
```

落ちたらコミットしない。

### コミットした後

`./e2e/e2e-cli.sh check HEAD` をバックグラウンドで起動し (Claude Code なら Bash の `run_in_background`)、
結果を待たずに次の作業へ進む。結果が出る前に次のコミットをしてよい。

終わったら、出力の `結果:` の行で次を決める。

| 結果 | すること |
|---|---|
| pass | 何もしない |
| fail | 出力の末尾とログを読んで直し、コミットしてから `check HEAD` を起動し直す。落ちたコミットがまだ HEAD で、push していなければ amend してよい |
| skipped | 何もしない。より新しいコミットの `check` が回っている |
| cancelled | 中断した `run` / `ui` が終わってから `check HEAD` を起動し直す |

fail の原因が環境 (Docker が動いていない、ネットワークが無い) なら、コードは直さずに起動し直す。

### push する前

`./e2e/e2e-cli.sh result HEAD` を見る。pass でなければ push しない。

- running: 起動済みの `check` の通知を待つ
- none / skipped / cancelled: `check HEAD` を起動して、終わるのを待つ
- fail: 直すのが先

利用者が push を指示したときも、pass でなければ結果を伝えて、push するか選んでもらう。

### E2E の仕組みで詰まったら

`./e2e/e2e-cli.sh` やその隣の `lib/` の資産で詰まったら (エラーの意味が取れない・この節の手順では足りない など)、
作業の報告の最後に指摘を出す。書き方は `e2e/lib/FEEDBACK.md` にある。無ければ何も出さない。
