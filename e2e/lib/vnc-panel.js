// UI mode の画面に noVNC のパネルを浮かべる。Dockerfile が build のときに
// playwright-core の uiMode.html の </body> の前へ埋め込む(このファイルは資産のまま)。
//
// `ui --vnc` のときだけ出る。起動時に /__e2e/vnc/vnc.html に届くかを見て、届かなければ
// 何もしない(--vnc なしの ui ではコンテナに noVNC が居ないので 502 になる)。
// /__e2e/vnc/ は Caddyfile.viewer が ui のコンテナの 6080 へ転送する。UI mode と同じ
// origin なので、iframe も websocket も別 origin の制約を受けない。
//
// **このページから出す fetch には x-pw-serviceworker: skip を付ける。** 2 回目以降の表示では
// ページが UI mode の service worker の管理下に入り、scope(/trace/)の外の URL でも全部
// そこを通る。付けないとトレースのリソース扱いにされて ERR_FAILED になり、開き直すと
// パネルが出なくなる(実測)。service worker はこのヘッダーの付いた要求を素通しする。
// iframe の読み込みは iframe 自身の navigation で、/__e2e/ は scope の外なので影響しない。
//
// パネルはタイトルバーで動かし、右下の角で大きさを変える。**ドラッグ中は iframe の
// pointer-events を止める** — 止めないとポインターが iframe に入った時点でイベントを
// 取られて、動きが止まる。位置と大きさは localStorage に残す(使えなければ既定の位置)。
(() => {
  if (window.top !== window) return;

  const BASE = '/__e2e/vnc/';
  const VIEW = BASE + 'vnc.html?autoconnect=true&resize=scale&view_only=true&path=__e2e/vnc/websockify';
  const KEY = 'e2e-vnc-panel';
  const MIN_W = 240, MIN_H = 160, BAR = 28;

  const load = () => {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
  };
  const save = (s) => {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 保存できなくても動く */ }
  };

  const reachable = async () => {
    // noVNC は ui のコンテナの中で playwright より先に立つが、念のため数回だけ待つ。
    for (let i = 0; i < 5; i++) {
      try {
        const r = await fetch(BASE + 'vnc.html', {
          method: 'HEAD', cache: 'no-store', headers: { 'x-pw-serviceworker': 'skip' },
        });
        if (r.ok) return true;
        if (r.status !== 502 && r.status !== 503) return false;
      } catch { /* 次へ */ }
      await new Promise((ok) => setTimeout(ok, 1000));
    }
    return false;
  };

  const mount = () => {
    const vw = () => document.documentElement.clientWidth;
    const vh = () => document.documentElement.clientHeight;
    const s = Object.assign({ w: 480, h: 330, x: null, y: null, collapsed: false }, load() || {});
    if (s.x === null) { s.x = vw() - s.w - 16; s.y = vh() - s.h - 16; }

    const host = document.createElement('div');
    host.id = 'e2e-vnc-panel';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        .p { position: fixed; z-index: 2147483000; display: flex; flex-direction: column;
             background: #1e1e1e; border: 1px solid #555; border-radius: 6px; overflow: hidden;
             box-shadow: 0 6px 24px rgba(0,0,0,.35); font: 12px/1 system-ui, sans-serif; }
        .bar { height: ${BAR}px; flex: none; display: flex; align-items: center; gap: 6px;
               padding: 0 6px 0 10px; background: #2d2d2d; color: #ddd; cursor: move;
               user-select: none; touch-action: none; }
        .t { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .b { all: unset; cursor: pointer; padding: 3px 6px; border-radius: 3px; color: #ccc; }
        .b:hover { background: #444; color: #fff; }
        iframe { flex: 1; width: 100%; border: 0; background: #000; }
        .rz { position: absolute; right: 0; bottom: 0; width: 14px; height: 14px; cursor: nwse-resize;
              touch-action: none;
              background: linear-gradient(135deg, transparent 50%, #888 50%, #888 60%, transparent 60%,
                                          transparent 75%, #888 75%, #888 85%, transparent 85%); }
        .p.c iframe, .p.c .rz { display: none; }
      </style>
      <div class="p">
        <div class="bar">
          <span class="t">noVNC（実行中のブラウザ・閲覧専用）</span>
          <a class="b" target="_blank" rel="noopener" title="別のタブで開く">↗</a>
          <button class="b" data-act="collapse" title="たたむ / 広げる">▁</button>
        </div>
        <iframe title="noVNC"></iframe>
        <div class="rz" title="大きさを変える"></div>
      </div>`;
    const p = root.querySelector('.p');
    const bar = root.querySelector('.bar');
    const frame = root.querySelector('iframe');
    const rz = root.querySelector('.rz');
    root.querySelector('a').href = VIEW;
    frame.src = VIEW;

    // 画面の外に出さない。バーだけは必ず掴める位置に残す。
    const apply = () => {
      s.w = Math.max(MIN_W, Math.min(s.w, vw()));
      s.h = Math.max(MIN_H, Math.min(s.h, vh()));
      const h = s.collapsed ? BAR : s.h;
      s.x = Math.max(0, Math.min(s.x, vw() - s.w));
      s.y = Math.max(0, Math.min(s.y, vh() - h));
      Object.assign(p.style, { left: s.x + 'px', top: s.y + 'px', width: s.w + 'px', height: h + 'px' });
      p.classList.toggle('c', s.collapsed);
    };

    // ドラッグ(移動と大きさ変更で共用)。setPointerCapture でバー/角が
    // ポインターを握り続け、iframe は pointer-events: none で素通しにする。
    const drag = (el, onMove) => {
      el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.target.closest('.b')) return;
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
        frame.style.pointerEvents = 'none';
        const start = { px: e.clientX, py: e.clientY, x: s.x, y: s.y, w: s.w, h: s.h };
        const move = (ev) => { onMove(ev.clientX - start.px, ev.clientY - start.py, start); apply(); };
        const up = () => {
          el.removeEventListener('pointermove', move);
          el.removeEventListener('pointerup', up);
          el.removeEventListener('pointercancel', up);
          frame.style.pointerEvents = '';
          save(s);
        };
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
      });
    };
    drag(bar, (dx, dy, o) => { s.x = o.x + dx; s.y = o.y + dy; });
    drag(rz, (dx, dy, o) => { s.w = o.w + dx; s.h = o.h + dy; });

    root.querySelector('[data-act=collapse]').addEventListener('click', () => {
      s.collapsed = !s.collapsed; apply(); save(s);
    });
    window.addEventListener('resize', apply);

    document.body.appendChild(host);
    apply();
  };

  const start = async () => { if (await reachable()) mount(); };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
})();
