#!/usr/bin/env python3
"""tajushin の OGP 画像（1200×630）を作る。

使い方:
  python3 ogp/make_ogp.py "ページのタイトル" [-s "サブタイトル"] [-o 出力.png] [--svg 出力.svg]

テンプレート（tajushin-ogp-template.svg）の id="title" と id="subtitle" の文字を差し替えて、
rsvg-convert で PNG にする。タイトルは自動で折り返す（最大 3 行）。3 行に入らないときは文字を
小さくし、それでも入らなければ末尾を「…」で省略する。行頭に句読点や小書きの仮名が来ないようにする。

必要なもの: rsvg-convert（librsvg2-bin）、IBM Plex Sans JP（ないと別の字体で描かれ、折り返し位置もずれる）
"""
from __future__ import annotations

import argparse
import re
import subprocess
import sys
import unicodedata
import xml.etree.ElementTree as ET
from pathlib import Path

HERE = Path(__file__).resolve().parent
TEMPLATE = HERE / "tajushin-ogp-template.svg"
SVG_NS = "http://www.w3.org/2000/svg"

X = 80              # タイトルの左端
MAX_W = 600         # タイトルの最大幅（右側のシンボルにかからない幅）
CENTER_Y = 322      # タイトルのかたまりの縦の中心
SIZES = (56, 48, 42)
MAX_LINES = 3
LINE_HEIGHT = 1.32
NO_LINE_START = set("、。，．・：；？！ー」』）］｝〉》】ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ")


def char_w(ch: str) -> float:
    """文字幅の目安（em）。IBM Plex Sans JP に合わせた大まかな値。"""
    if unicodedata.east_asian_width(ch) in "WF":
        return 1.0
    if ch == " ":
        return 0.28
    if ch in "il.,:;|!'`":
        return 0.3
    if ch in "mwMW":
        return 0.85
    if ch.isupper():
        return 0.68
    return 0.56


def width(s: str) -> float:
    return sum(char_w(c) for c in s)


def wrap(text: str, size: int) -> list[str]:
    limit = MAX_W / size
    tokens = re.findall(r"[A-Za-z0-9_\-./:@#+]+|\s|.", text.strip())
    lines, cur = [], ""
    for tok in tokens:
        if width(cur + tok) > limit and cur.strip():
            if tok[0] in NO_LINE_START and len(cur) > 1:    # 行頭禁則：前の 1 文字を次の行へ送る
                tok, cur = cur[-1] + tok, cur[:-1]
            lines.append(cur.rstrip())
            cur = "" if tok.isspace() else tok
        else:
            cur += tok
    if cur.strip():
        lines.append(cur.rstrip())
    return lines


def layout(text: str) -> tuple[int, list[str]]:
    for size in SIZES:
        lines = wrap(text, size)
        if len(lines) <= MAX_LINES:
            return size, lines
    size = SIZES[-1]
    lines = wrap(text, size)[:MAX_LINES]
    last = lines[-1]
    while last and width(last + "…") > MAX_W / size:
        last = last[:-1]
    lines[-1] = last.rstrip() + "…"
    return size, lines


def build(title: str, subtitle: str | None = None) -> str:
    ET.register_namespace("", SVG_NS)
    root = ET.parse(TEMPLATE).getroot()
    t = root.find(".//*[@id='title']")
    size, lines = layout(title)
    lh = size * LINE_HEIGHT
    first = CENTER_Y - len(lines) * lh / 2 + size * 0.9
    for child in list(t):
        t.remove(child)
    t.text = None
    t.set("font-size", str(size))
    for i, line in enumerate(lines):
        ts = ET.SubElement(t, f"{{{SVG_NS}}}tspan", x=str(X), y=f"{first + i * lh:.1f}")
        ts.text = line
    st = root.find(".//*[@id='subtitle']")
    if subtitle is not None and st is not None:
        st.text = subtitle
    return ET.tostring(root, encoding="unicode")


def main():
    ap = argparse.ArgumentParser(description="tajushin の OGP 画像（1200×630）を作る")
    ap.add_argument("title", help="ページのタイトル")
    ap.add_argument("-s", "--subtitle", help="左下の小さな文字（省略時はテンプレートのまま）")
    ap.add_argument("-o", "--output", default="ogp.png", help="出力する PNG（既定：ogp.png）")
    ap.add_argument("--svg", help="差し替えた SVG も保存する場合のパス")
    a = ap.parse_args()
    svg = build(a.title, a.subtitle)
    if a.svg:
        Path(a.svg).write_text(svg, encoding="utf-8")
    r = subprocess.run(["rsvg-convert", "-w", "1200", "-h", "630", "-o", a.output],
                       input=svg.encode(), capture_output=True)
    if r.returncode:
        sys.exit(r.stderr.decode())
    print(a.output)


if __name__ == "__main__":
    main()
