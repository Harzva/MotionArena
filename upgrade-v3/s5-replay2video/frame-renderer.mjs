/**
 * MotionArena M3 — Zero-Glue 60fps CFR BT.709 Pure-White Frame Renderer
 *
 * Renders crisp 1080×1920 60fps CFR frames using pure-white `#FFFFFF` / Codex Gray `#F9F9F9`
 * zero-AI-demo aesthetic (ZERO dark-blue AI demo background, ZERO dark or military green).
 * Streams raw RGB24 frames directly into ffmpeg (`-fps_mode cfr`, `yuv420p`, `bt709`, `+faststart`).
 *
 * Includes exported Vibe-Motion spring physics helpers:
 *   `spring()`, `counters()`, `burst()`, `wipe()`
 *
 * Zero external npm dependencies, zero per-game custom glue code.
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn, spawnSync } from "node:child_process";

const FFMPEG_BIN = fs.existsSync("<LOCAL_BIN>")
  ? "<LOCAL_BIN>"
  : "ffmpeg";

const FFPROBE_BIN = fs.existsSync("<LOCAL_BIN>")
  ? "<LOCAL_BIN>"
  : "ffprobe";

export const PALETTE = Object.freeze({
  canvas: "#FFFFFF",
  surface: "#F9F9F9",
  hover: "#F3F3F3",
  selected: "#EEEFEF",
  border: "#E5E7EB",
  grid: "#ECEEF1",
  heading: "#202123",
  body: "#4E5052",
  muted: "#646669",
  primary: "#191C1D",
  leadBlue: "#2563EB",
  leadTint: "#DBEAFE",
  steel: "#3B5B78",
  danger: "#DC2626",
  dangerSoft: "#FEE2E2",
  amber: "#D97706",
  amberSoft: "#FEF3C7",
  indigo: "#4F46E5"
});

export function spring(t, stiffness = 210, damping = 18) {
  if (t <= 0) return 0;
  if (t >= 2.5) return 1;
  const omega = Math.sqrt(Math.max(1, stiffness));
  const zeta = damping / (2 * omega);
  if (zeta < 1) {
    const wd = omega * Math.sqrt(1 - zeta * zeta);
    return 1 - Math.exp(-zeta * omega * t) * (Math.cos(wd * t) + (zeta / Math.sqrt(1 - zeta * zeta)) * Math.sin(wd * t));
  }
  return 1 - Math.exp(-omega * t) * (1 + omega * t);
}

export function counters(from, to, progress) {
  const p = Math.max(0, Math.min(1, Number(progress) || 0));
  const eased = 1 - (1 - p) ** 3;
  return from + (to - from) * eased;
}

export function burst(progress, count = 14) {
  const p = Math.max(0, Math.min(1, Number(progress) || 0));
  const particles = [];
  for (let i = 0; i < count; i++) {
    const angle = (i * 2 * Math.PI) / count + (i % 2) * 0.12;
    const speed = 1 + (i % 3) * 0.28;
    const dist = (1 - (1 - p) ** 2.2) * 145 * speed;
    const alpha = Math.max(0, 1 - p * 1.15);
    const radius = Math.max(1.5, (1 - p) * (i % 2 === 0 ? 7 : 4.5));
    particles.push({ angle, dist, alpha, radius });
  }
  return {
    progress: p,
    ringRadius: 20 + (1 - (1 - p) ** 2.4) * 155,
    ringAlpha: Math.max(0, 1 - p * 1.2),
    particles
  };
}

export function wipe(progress) {
  const p = Math.max(0, Math.min(1, Number(progress) || 0));
  return p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2;
}

const PYTHON_RENDER_SCRIPT = String.raw`
import json
import math
import os
import sys
from PIL import Image, ImageDraw, ImageFont

W, H = 1080, 1920

# Palette: Pure White / Codex Gray / Charcoal / Cobalt Blue / Crimson Danger
# Zero dark blue AI Demo background, zero dark/military green!
C_BG = (255, 255, 255)
C_SURF = (249, 249, 249)
C_PILL = (243, 243, 243)
C_SEL = (238, 239, 239)
C_BDR = (229, 231, 235)
C_BDR_STRONG = (209, 213, 219)
C_GRID = (236, 238, 241)
C_HEAD = (32, 33, 35)
C_BODY = (78, 80, 82)
C_MUTED = (100, 102, 105)
C_PRIMARY = (25, 28, 29)
C_BLUE = (37, 99, 235)
C_BLUE_SOFT = (219, 234, 254)
C_BLUE_WASH = (239, 246, 255)
C_STEEL = (59, 91, 120)
C_RED = (220, 38, 38)
C_RED_SOFT = (254, 226, 226)
C_AMBER = (217, 119, 6)
C_AMBER_SOFT = (254, 243, 199)
C_INDIGO = (79, 70, 229)

ACTOR_COLORS = [C_BLUE, C_PRIMARY, C_RED, C_AMBER, C_INDIGO, C_STEEL]

def load_font_chain(size, weight="regular"):
    pingfang = "/System/Library/AssetsV2/com_apple_MobileAsset_Font8/86ba2c91f017a3749571a82f2c6d890ac7ffb2fb.asset/AssetData/PingFang.ttc"
    pf_idx = {"regular": 3, "medium": 7, "semibold": 11, "bold": 11, "light": 15}.get(weight, 3)
    if weight == "mono":
        for p, idx in [("/System/Library/Fonts/Menlo.ttc", 0), ("/System/Library/Fonts/SFNSMono.ttf", 0)]:
            if os.path.exists(p):
                try:
                    return ImageFont.truetype(p, size, index=idx)
                except Exception:
                    pass
    if weight == "mono_bold":
        for p, idx in [("/System/Library/Fonts/Menlo.ttc", 1), ("/System/Library/Fonts/SFNSMono.ttf", 0)]:
            if os.path.exists(p):
                try:
                    return ImageFont.truetype(p, size, index=idx)
                except Exception:
                    pass
    cands = [
        (pingfang, pf_idx),
        ("/System/Library/Fonts/Hiragino Sans GB.ttc", 2 if weight in ("semibold", "bold") else 0),
        ("/System/Library/Fonts/STHeiti Medium.ttc", 0),
        ("/System/Library/Fonts/HelveticaNeue.ttc", 1 if weight in ("semibold", "bold") else 0),
    ]
    for p, idx in cands:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size, index=idx)
            except Exception:
                continue
    return ImageFont.load_default()

FONTS = {
    "xxs_mono": load_font_chain(18, "mono_bold"),
    "xs": load_font_chain(22, "medium"),
    "xs_mono": load_font_chain(21, "mono_bold"),
    "sm": load_font_chain(25, "medium"),
    "sm_semi": load_font_chain(26, "semibold"),
    "sm_mono": load_font_chain(24, "mono_bold"),
    "md": load_font_chain(30, "medium"),
    "md_semi": load_font_chain(31, "semibold"),
    "md_mono": load_font_chain(30, "mono_bold"),
    "lg": load_font_chain(38, "semibold"),
    "xl": load_font_chain(46, "bold"),
    "xl_mono": load_font_chain(48, "mono_bold"),
    "hero": load_font_chain(64, "bold"),
    "hero_mono": load_font_chain(72, "mono_bold"),
    "cover_xl": load_font_chain(94, "bold"),
    "cover_lg": load_font_chain(58, "bold"),
    "cover_num": load_font_chain(112, "mono_bold"),
}

NO_START_CHARS = set("，。！？、；：」』】）〉》”’.,!?;:)]}%~")

SUIT_TEXT_FALLBACK = {
    "♠": "黑桃",
    "♥": "红桃",
    "♦": "方块",
    "♣": "梅花",
    "♤": "黑桃",
    "♡": "红桃",
    "♢": "方块",
    "♧": "梅花",
}

def sanitize_glyphs(s):
    out = []
    for ch in str(s or ""):
        if ch in SUIT_TEXT_FALLBACK:
            out.append(SUIT_TEXT_FALLBACK[ch])
        else:
            out.append(ch)
    return "".join(out)

def has_non_ascii_cjk(s):
    for ch in str(s or ""):
        o = ord(ch)
        if o > 0x2000 and ch not in "·—–•Δ…×÷±→←↑↓":
            return True
    return False

def pick_font(s, mono_key, cjk_key):
    return FONTS[cjk_key] if has_non_ascii_cjk(s) else FONTS[mono_key]

def clamp(v, lo=0.0, hi=1.0):
    return lo if v < lo else (hi if v > hi else v)

def spring(t, stiffness=210.0, damping=18.0):
    if t <= 0.0:
        return 0.0
    if t >= 2.5:
        return 1.0
    omega = math.sqrt(max(1.0, stiffness))
    zeta = damping / (2.0 * omega)
    if zeta < 1.0:
        wd = omega * math.sqrt(1.0 - zeta * zeta)
        return 1.0 - math.exp(-zeta * omega * t) * (math.cos(wd * t) + (zeta / math.sqrt(1.0 - zeta * zeta)) * math.sin(wd * t))
    return 1.0 - math.exp(-omega * t) * (1.0 + omega * t)

def ease_out_cubic(p):
    p = clamp(p)
    return 1.0 - (1.0 - p) ** 3

def ease_in_out_cubic(p):
    p = clamp(p)
    return 4.0 * p * p * p if p < 0.5 else 1.0 - ((-2.0 * p + 2.0) ** 3) / 2.0

def text_w(draw, s, font):
    if not s:
        return 0
    bb = draw.textbbox((0, 0), s, font=font)
    return bb[2] - bb[0]

def wrap_text(draw, s, font, max_w, max_lines=3):
    s = str(s or "").strip()
    if not s:
        return [""]
    lines = []
    cur = ""
    i = 0
    n = len(s)
    while i < n:
        ch = s[i]
        if ch == "\n":
            lines.append(cur)
            cur = ""
            i += 1
            if len(lines) >= max_lines:
                break
            continue
        test = cur + ch
        if text_w(draw, test, font) <= max_w or not cur:
            cur = test
            i += 1
        else:
            # CJK kinsoku: keep closing punctuation glued to previous line when possible
            if ch in NO_START_CHARS and len(cur) >= 2:
                moved = cur[-1]
                lines.append(cur[:-1])
                cur = moved + ch
                i += 1
            else:
                lines.append(cur)
                cur = ch
                i += 1
            if len(lines) >= max_lines:
                cur = s[i - len(cur):] if cur else ""
                break
    if cur and len(lines) < max_lines:
        lines.append(cur)
    elif cur and len(lines) == max_lines:
        last = lines[-1]
        if len(cur) == 1 and cur in NO_START_CHARS and text_w(draw, last + cur, font) <= max_w + 34:
            lines[-1] = last + cur
        else:
            while last and text_w(draw, last + "…", font) > max_w:
                last = last[:-1]
            lines[-1] = (last + "…") if last else "…"
    return lines

def truncate_text(draw, s, font, max_w):
    s = str(s or "").strip()
    if text_w(draw, s, font) <= max_w:
        return s
    while s and text_w(draw, s + "…", font) > max_w:
        s = s[:-1]
    return (s + "…") if s else "…"

def lerp(a, b, t):
    return a + (b - a) * t

def sample_series(series, frac):
    n = len(series)
    if n == 0:
        return {"win_prob": 0.5, "score_norm": 0.5, "danger_index": 0.15, "progress_pct": 0.0, "tick": 0}
    if n == 1:
        return series[0]
    pos = clamp(frac) * (n - 1)
    lo = int(math.floor(pos))
    hi = min(n - 1, lo + 1)
    t = pos - lo
    a, b = series[lo], series[hi]
    return {
        "win_prob": lerp(float(a.get("win_prob", 0.5)), float(b.get("win_prob", 0.5)), t),
        "score_norm": lerp(float(a.get("score_norm", 0.5)), float(b.get("score_norm", 0.5)), t),
        "danger_index": lerp(float(a.get("danger_index", 0.15)), float(b.get("danger_index", 0.15)), t),
        "progress_pct": lerp(float(a.get("progress_pct", 0.0)), float(b.get("progress_pct", 0.0)), t),
        "tick": int(round(lerp(float(a.get("tick", 0)), float(b.get("tick", 0)), t))),
    }

def blend_color(c1, c2, alpha):
    a = clamp(alpha)
    return tuple(int(round(c1[i] * (1.0 - a) + c2[i] * a)) for i in range(3))

def build_smooth_points(values, x0, x1, y0, y1, count=140):
    n = len(values)
    if n == 0:
        return [(x0, (y0 + y1) * 0.5), (x1, (y0 + y1) * 0.5)]
    if n == 1:
        yy = y1 - clamp(values[0]) * (y1 - y0)
        return [(x0, yy), (x1, yy)]
    pts = []
    for k in range(count):
        f = k / float(count - 1)
        pos = f * (n - 1)
        i = int(math.floor(pos))
        t = pos - i
        p0 = values[max(0, i - 1)]
        p1 = values[i]
        p2 = values[min(n - 1, i + 1)]
        p3 = values[min(n - 1, i + 2)]
        # Catmull-Rom clamped to [0, 1]
        t2 = t * t
        t3 = t2 * t
        v = 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
        v = clamp(v, 0.01, 0.99)
        x = x0 + f * (x1 - x0)
        y = y1 - v * (y1 - y0)
        pts.append((x, y))
    return pts

def draw_top_header(draw, spec, progress, active_seg):
    meta = spec["meta"]
    deep_link = spec["deep_link"]
    mode_tag = "RESIM" if meta["replay_capture_mode"] == "deterministic_resim" else "LOCKSTEP"

    # Top progress hairline
    draw.rectangle([0, 0, W, 8], fill=C_PILL)
    pw = max(6, int(W * clamp(progress)))
    draw.rectangle([0, 0, pw, 8], fill=C_BLUE)

    # Brand mark + deep link badge (wider pill + crisp mono font so full ?game&seed&ghost=1 fits!)
    y = 42
    draw.rounded_rectangle([48, y, 756, y + 62], radius=31, fill=C_PILL, outline=C_BDR, width=2)
    draw.ellipse([70, y + 21, 90, y + 41], fill=C_BLUE)
    dl_font = pick_font(deep_link, "xxs_mono", "xs")
    dl_show = truncate_text(draw, deep_link, dl_font, 636)
    draw.text((102, y + 20), dl_show, font=dl_font, fill=C_HEAD)

    # Capture mode pill
    mx0 = 774
    draw.rounded_rectangle([mx0, y, 1032, y + 62], radius=31, fill=C_PRIMARY if mode_tag == "LOCKSTEP" else C_BLUE_WASH, outline=C_PRIMARY if mode_tag == "LOCKSTEP" else C_BLUE_SOFT, width=2)
    mc = (255, 255, 255) if mode_tag == "LOCKSTEP" else C_BLUE
    mode_lbl = f"{mode_tag}·60"
    mw = text_w(draw, mode_lbl, FONTS["xxs_mono"])
    draw.text((mx0 + (258 - mw) * 0.5, y + 20), mode_lbl, font=FONTS["xxs_mono"], fill=mc)

def draw_matchup_header(draw, spec, cur_event, cur_sample, frame_t):
    meta = spec["meta"]
    actors = meta.get("actors") or [{"model_id": "Arena Player", "seat_id": "S0"}]
    # Title subtitle
    title = truncate_text(draw, meta.get("title_zh") or meta.get("game_id"), FONTS["md_semi"], 984)
    draw.text((48, 130), title, font=FONTS["md_semi"], fill=C_HEAD)

    # Actor matchup pills (2 pills side-by-side or 2x2 grid for 3-4+ actors)
    shown = actors[:4]
    y_top = 186
    if len(shown) <= 2:
        gap = 20
        pw = (984 - gap) // 2
        for i, act in enumerate(shown):
            x0 = 48 + i * (pw + gap)
            is_active = (act.get("seat_id") == cur_event.get("seat_id")) or (act.get("model_id") == cur_event.get("model_id"))
            fill = C_BLUE_WASH if (is_active and i == 0) else (C_SEL if is_active else C_SURF)
            stroke = ACTOR_COLORS[i % len(ACTOR_COLORS)] if is_active else C_BDR
            sw = 3 if is_active else 2
            draw.rounded_rectangle([x0, y_top, x0 + pw, y_top + 118], radius=24, fill=fill, outline=stroke, width=sw)
            # Seat color bar
            draw.rounded_rectangle([x0 + 18, y_top + 26, x0 + 28, y_top + 92], radius=5, fill=ACTOR_COLORS[i % len(ACTOR_COLORS)])
            name = truncate_text(draw, act["model_id"], FONTS["lg"], pw - 70)
            draw.text((x0 + 44, y_top + 20), name, font=FONTS["lg"], fill=C_HEAD)
            pct = cur_sample["win_prob"] * 100.0 if i == 0 else (1.0 - cur_sample["win_prob"]) * 100.0
            sub = f"S{i} · WIN {pct:04.1f}%" if len(shown) == 2 else f"{act.get('seat_id', 'S0')} · {act.get('actions_count', 0)} steps"
            draw.text((x0 + 44, y_top + 74), sub, font=FONTS["xs_mono"], fill=C_BLUE if (is_active and i == 0) else C_MUTED)
    else:
        gap_x, gap_y = 18, 14
        pw = (984 - gap_x) // 2
        ph = 76
        for i, act in enumerate(shown):
            col, row = i % 2, i // 2
            x0 = 48 + col * (pw + gap_x)
            yy = y_top + row * (ph + gap_y)
            is_active = (act.get("seat_id") == cur_event.get("seat_id")) or (act.get("model_id") == cur_event.get("model_id"))
            fill = C_BLUE_WASH if is_active else C_SURF
            stroke = ACTOR_COLORS[i % len(ACTOR_COLORS)] if is_active else C_BDR
            draw.rounded_rectangle([x0, yy, x0 + pw, yy + ph], radius=20, fill=fill, outline=stroke, width=3 if is_active else 2)
            draw.ellipse([x0 + 18, yy + 28, x0 + 38, yy + 48], fill=ACTOR_COLORS[i % len(ACTOR_COLORS)])
            name = truncate_text(draw, act["model_id"], FONTS["md_semi"], pw - 68)
            draw.text((x0 + 50, yy + 20), name, font=FONTS["md_semi"], fill=C_HEAD)

def draw_telemetry_chart(draw, img, spec, cur_idx_frac, cur_sample, active_seg, frame_idx):
    fps = spec["fps"]
    series = spec["series"]
    highlights = spec["highlights"]

    cx0, cy0, cx1, cy1 = 48, 368, 1032, 1020
    draw.rounded_rectangle([cx0, cy0, cx1, cy1], radius=30, fill=C_SURF, outline=C_BDR, width=2)

    # Chart header inside card
    draw.text((cx0 + 34, cy0 + 24), "TELEMETRY PULSE · LIVE", font=FONTS["xs_mono"], fill=C_MUTED)
    legend_x = cx1 - 390
    draw.rounded_rectangle([legend_x, cy0 + 28, legend_x + 18, cy0 + 44], radius=4, fill=C_BLUE)
    draw.text((legend_x + 26, cy0 + 22), "WIN%", font=FONTS["xs_mono"], fill=C_BODY)
    draw.rounded_rectangle([legend_x + 120, cy0 + 28, legend_x + 138, cy0 + 44], radius=4, fill=C_PRIMARY)
    draw.text((legend_x + 146, cy0 + 22), "SCORE", font=FONTS["xs_mono"], fill=C_BODY)
    draw.rounded_rectangle([legend_x + 256, cy0 + 28, legend_x + 274, cy0 + 44], radius=4, fill=C_RED)
    draw.text((legend_x + 282, cy0 + 22), "RISK", font=FONTS["xs_mono"], fill=C_BODY)

    gx0, gy0, gx1, gy1 = cx0 + 40, cy0 + 100, cx1 - 40, cy1 - 128

    # Subtle horizontal grid lines
    for gi in range(5):
        gy = gy0 + (gy1 - gy0) * (gi / 4.0)
        draw.line([(gx0, gy), (gx1, gy)], fill=C_GRID, width=2)
        lbl = f"{100 - gi * 25}"
        draw.text((gx0, gy - 26), lbl, font=FONTS["xs_mono"], fill=C_MUTED)

    n = max(1, len(series))
    # Highlight chapter bands
    for hl in highlights:
        hs = clamp(hl["start_idx"] / max(1, n - 1))
        he = clamp(hl["end_idx"] / max(1, n - 1))
        bx0 = gx0 + hs * (gx1 - gx0)
        bx1 = max(bx0 + 26, gx0 + he * (gx1 - gx0))
        is_cur_hl = (active_seg.get("highlight_rank") == hl["rank"])
        band_fill = C_RED_SOFT if (is_cur_hl and hl["rank"] == 1) else (C_BLUE_WASH if is_cur_hl else (243, 244, 246))
        draw.rectangle([bx0, gy0, bx1, gy1], fill=band_fill)
        draw.line([(bx0, gy0), (bx1, gy0)], fill=C_RED if (is_cur_hl and hl["rank"] == 1) else C_BLUE, width=4 if is_cur_hl else 2)
        tag = f"H{hl['rank']}"
        tw = text_w(draw, tag, FONTS["xs_mono"])
        draw.rounded_rectangle([bx0 + (bx1 - bx0 - tw - 18) * 0.5, gy0 - 34, bx0 + (bx1 - bx0 + tw + 18) * 0.5, gy0 - 4], radius=10, fill=C_RED if hl["rank"] == 1 else C_PRIMARY)
        draw.text((bx0 + (bx1 - bx0 - tw) * 0.5, gy0 - 32), tag, font=FONTS["xs_mono"], fill=(255, 255, 255))

    # Danger spike bars along bottom
    bar_count = min(64, max(16, len(series)))
    bw = (gx1 - gx0) / float(bar_count)
    for bi in range(bar_count):
        f = bi / float(max(1, bar_count - 1))
        dv = float(sample_series(series, f)["danger_index"])
        bh = dv * 95.0
        bx = gx0 + bi * bw
        col = C_RED if (f <= cur_idx_frac and dv >= 0.55) else (blend_color(C_BDR, C_AMBER, dv) if f <= cur_idx_frac else C_BDR)
        draw.rounded_rectangle([bx + 2, gy1 - bh, bx + max(4, bw - 3), gy1], radius=3, fill=col)

    # Precomputed curves (full faint ghost line + active revealed cobalt line)
    wp_pts = spec["_wp_pts"]
    sc_pts = spec["_sc_pts"]

    # Ghost full trajectory (smooth curve joints)
    draw.line(wp_pts, fill=C_BDR_STRONG, width=4, joint="curve")
    draw.line(sc_pts, fill=C_GRID, width=3, joint="curve")

    # Active portion up to playhead (fast flat wash — zero per-frame RGBA alloc!)
    reveal_n = max(2, int(round(clamp(cur_idx_frac) * (len(wp_pts) - 1))) + 1)
    active_wp = wp_pts[:reveal_n]
    active_sc = sc_pts[:reveal_n]
    if len(active_wp) >= 2:
        poly = active_wp + [(active_wp[-1][0], gy1), (active_wp[0][0], gy1)]
        draw.polygon(poly, fill=C_BLUE_WASH)
        # Re-draw faint horizontal grid lines over wash for editorial crispness
        for gi in range(5):
            gy_l = gy0 + (gy1 - gy0) * (gi / 4.0)
            draw.line([(gx0, gy_l), (min(gx1, active_wp[-1][0]), gy_l)], fill=C_BLUE_SOFT, width=1)
        # Re-draw visible danger bars over wash
        for bi in range(bar_count):
            f = bi / float(max(1, bar_count - 1))
            if f > cur_idx_frac:
                break
            dv = float(sample_series(series, f)["danger_index"])
            bh = dv * 95.0
            bx = gx0 + bi * bw
            col = C_RED if dv >= 0.55 else blend_color(C_BDR, C_AMBER, dv)
            draw.rounded_rectangle([bx + 2, gy1 - bh, bx + max(4, bw - 3), gy1], radius=3, fill=col)
        draw.line(active_sc, fill=C_PRIMARY, width=4, joint="curve")
        draw.line(active_wp, fill=C_BLUE, width=8, joint="curve")

    # Playhead cursor & pulsing beacon
    px, py = active_wp[-1]
    draw.line([(px, gy0), (px, gy1)], fill=C_PRIMARY, width=3)
    draw.ellipse([px - 18, py - 18, px + 18, py + 18], fill=C_BLUE_SOFT)
    draw.ellipse([px - 10, py - 10, px + 10, py + 10], fill=C_BLUE, outline=(255, 255, 255), width=3)

    # Burst shockwave at exact peak frame inside highlight segments!
    peak_frame = active_seg.get("peak_frame")
    hl_obj = active_seg.get("highlight")
    if peak_frame is not None and hl_obj is not None:
        dt_s = (frame_idx - peak_frame) / float(fps)
        if 0.0 <= dt_s <= 1.2:
            bp = clamp(dt_s / 0.85)
            ring_r = 18.0 + (1.0 - (1.0 - bp) ** 2.4) * 140.0
            ring_col = blend_color(C_SURF, C_RED if hl_obj["rank"] == 1 else C_BLUE, max(0.0, 1.0 - bp * 1.15))
            draw.ellipse([px - ring_r, py - ring_r, px + ring_r, py + ring_r], outline=ring_col, width=max(1, int(6 * (1.0 - bp))))
            for ki in range(12):
                ang = (ki * 2.0 * math.pi) / 12.0 + (ki % 2) * 0.14
                spd = 1.0 + (ki % 3) * 0.25
                dist = (1.0 - (1.0 - bp) ** 2.1) * 130.0 * spd
                pr = max(2.0, (1.0 - bp) * (8.0 if ki % 2 == 0 else 5.0))
                kx = px + math.cos(ang) * dist
                ky = py + math.sin(ang) * dist
                if cx0 + 16 < kx < cx1 - 16 and gy0 + 16 < ky < gy1 - 16:
                    pcol = blend_color(C_SURF, C_RED if ki % 3 == 0 else C_BLUE, max(0.0, 1.0 - bp))
                    draw.ellipse([kx - pr, ky - pr, kx + pr, ky + pr], fill=pcol)

            # Spring swing stamp badge positioned cleanly INSIDE plot area (never overlaps legend or H-tags!)
            sp = spring(dt_s, 260.0, 17.0)
            delta_wp = hl_obj.get("delta_win_prob", 0.0) * 100.0
            stamp_txt = f"Δ{delta_wp:.1f}% SWING" if delta_wp >= 2.0 else f"RISK {hl_obj.get('danger_index', 0.0)*100:.0f}%"
            sw = text_w(draw, stamp_txt, FONTS["md_mono"]) + 44
            sh = 62
            sx = clamp(px - sw * 0.5, gx0 + 12, gx1 - sw - 12)
            sy = gy0 + 20 + (1.0 - sp) * -18
            draw.rounded_rectangle([sx, sy, sx + sw, sy + sh], radius=16, fill=C_RED if hl_obj["rank"] == 1 else C_PRIMARY)
            draw.text((sx + 22, sy + 15), stamp_txt, font=FONTS["md_mono"], fill=(255, 255, 255))

    # Bottom 3-metric telemetry bar inside chart card
    by = cy1 - 102
    draw.line([(cx0 + 34, by - 12), (cx1 - 34, by - 12)], fill=C_BDR, width=2)
    metrics = [
        ("WIN PROB", f"{cur_sample['win_prob']*100:04.1f}%", C_BLUE),
        ("SCORE NORM", f"{cur_sample['score_norm']:.2f}", C_HEAD),
        ("DANGER", f"{cur_sample['danger_index']*100:04.1f}%", C_RED if cur_sample["danger_index"] >= 0.55 else C_BODY),
        ("TICK", f"{cur_sample['tick']}", C_HEAD),
    ]
    cw = (cx1 - cx0 - 68) / 4.0
    for mi, (lbl, val, vc) in enumerate(metrics):
        mx = cx0 + 34 + mi * cw
        draw.text((mx, by + 2), lbl, font=FONTS["xs_mono"], fill=C_MUTED)
        draw.text((mx, by + 30), val, font=FONTS["xl_mono"], fill=vc)

def draw_action_thought_card(draw, spec, cur_event, cur_sample, active_seg, frame_idx):
    fps = spec["fps"]
    seg_t = (frame_idx - active_seg["start_frame"]) / float(fps)
    wp = ease_in_out_cubic(clamp(seg_t / 0.28))

    cx0, cy0, cx1, cy1 = 48, 1054, 1032, 1650
    draw.rounded_rectangle([cx0, cy0, cx1, cy1], radius=30, fill=C_SURF, outline=C_BDR, width=2)

    # Active chapter pill + left vertical accent bar
    hl = active_seg.get("highlight")
    accent = C_RED if (hl and hl["rank"] == 1) else (C_BLUE if hl else C_PRIMARY)
    slide_x = int((1.0 - wp) * 36)
    draw.rounded_rectangle([cx0 + 28, cy0 + 34, cx0 + 38, cy1 - 34], radius=5, fill=accent)

    badge_txt = active_seg.get("label_zh", "MATCH REPLAY")
    bw = text_w(draw, badge_txt, FONTS["sm_semi"]) + 42
    draw.rounded_rectangle([cx0 + 62 + slide_x, cy0 + 34, min(cx1 - 34, cx0 + 62 + slide_x + bw), cy0 + 88], radius=18, fill=C_RED_SOFT if accent == C_RED else C_BLUE_WASH)
    draw.text((cx0 + 83 + slide_x, cy0 + 45), badge_txt, font=FONTS["sm_semi"], fill=accent)

    # Actor + Action chip (CJK-safe font selection & suit glyph fallback so zero tofu boxes ever appear!)
    actor_lbl = f"{cur_event.get('model_id', 'unknown')}"
    draw.text((cx0 + 62 + slide_x, cy0 + 114), actor_lbl, font=FONTS["xl"], fill=C_HEAD)
    act_str = sanitize_glyphs(cur_event.get("action", "step"))
    act_font = pick_font(act_str, "sm_mono", "sm_semi")
    act_raw = truncate_text(draw, act_str, act_font, 880)
    aw = min(910, text_w(draw, act_raw, act_font) + 40)
    draw.rounded_rectangle([cx0 + 62 + slide_x, cy0 + 186, cx0 + 62 + slide_x + aw, cy0 + 242], radius=14, fill=C_PILL, outline=C_BDR, width=2)
    draw.text((cx0 + 82 + slide_x, cy0 + 196 if act_font == FONTS["sm_semi"] else cy0 + 199), act_raw, font=act_font, fill=C_BODY)

    # Real thought_summary wrapped boldly (readable at 360px phone width!)
    thought = sanitize_glyphs(cur_event.get("thought_summary") or cur_event.get("action") or "")
    lines = wrap_text(draw, thought, FONTS["lg"], 900, max_lines=4)
    ly = cy0 + 278
    for ln in lines:
        draw.text((cx0 + 62 + slide_x, ly), ln, font=FONTS["lg"], fill=C_HEAD)
        ly += 56

    # Bottom progress strip inside card
    py = cy1 - 76
    draw.line([(cx0 + 62, py - 18), (cx1 - 40, py - 18)], fill=C_BDR, width=2)
    pct = clamp(cur_sample["progress_pct"] / 100.0)
    bar_w = cx1 - 40 - (cx0 + 62)
    draw.text((cx0 + 62, py), f"PROGRESS {cur_sample['progress_pct']:05.1f}%", font=FONTS["xs_mono"], fill=C_MUTED)
    ev_i = cur_event.get("_idx", 0) + 1
    draw.text((cx1 - 240, py), f"STEP {ev_i}/{len(spec['events'])}", font=FONTS["xs_mono"], fill=C_MUTED)
    draw.rounded_rectangle([cx0 + 62, py + 34, cx1 - 40, py + 50], radius=8, fill=C_BDR)
    draw.rounded_rectangle([cx0 + 62, py + 34, cx0 + 62 + max(16, int(bar_w * pct)), py + 50], radius=8, fill=accent)

def draw_end_card(draw, spec, active_seg, frame_idx):
    fps = spec["fps"]
    seg_t = (frame_idx - active_seg["start_frame"]) / float(fps)
    sp = spring(seg_t, 190.0, 17.0)
    card = spec["six_axes"]
    axes = card["axes"][:6]

    # Pure white editorial showcase card
    cx0, cy0, cx1, cy1 = 48, 150, 1032, 1650
    draw.rounded_rectangle([cx0, cy0, cx1, cy1], radius=36, fill=C_SURF, outline=C_BDR_STRONG, width=2)

    draw.text((cx0 + 54, cy0 + 48), "MOTIONARENA · ARENA POWER", font=FONTS["sm_mono"], fill=C_MUTED)
    model_name = truncate_text(draw, card["model_id"], FONTS["hero"], 650)
    draw.text((cx0 + 54, cy0 + 96), model_name, font=FONTS["hero"], fill=C_HEAD)
    draw.text((cx0 + 54, cy0 + 178), truncate_text(draw, card.get("title_zh", ""), FONTS["md"], 620), font=FONTS["md"], fill=C_BODY)

    # Overall score pill counting up via ease_out_cubic
    score_val = float(card["overall_score"]) * ease_out_cubic(clamp(seg_t / 0.85))
    draw.rounded_rectangle([cx1 - 246, cy0 + 52, cx1 - 48, cy0 + 196], radius=26, fill=C_PRIMARY)
    s_txt = f"{score_val:04.1f}"
    sw = text_w(draw, s_txt, FONTS["hero_mono"])
    draw.text((cx1 - 147 - sw * 0.5, cy0 + 68), s_txt, font=FONTS["hero_mono"], fill=(255, 255, 255))
    arch = card.get("archetype_zh", "均衡战力")
    aw = text_w(draw, arch, FONTS["xs"])
    draw.text((cx1 - 147 - aw * 0.5, cy0 + 150), arch, font=FONTS["xs"], fill=(229, 231, 235))

    # 6-Axis Radar Hexagon springing outward from center!
    rcx, rcy = W // 2, cy0 + 675
    rad = 265.0
    def pt(i, frac):
        ang = -math.pi / 2.0 + (i * 2.0 * math.pi) / 6.0
        return (rcx + math.cos(ang) * rad * frac, rcy + math.sin(ang) * rad * frac)

    for lv in (0.25, 0.5, 0.75, 1.0):
        pts = [pt(i, lv) for i in range(6)]
        draw.polygon(pts, fill=C_BG if lv == 1.0 else None, outline=C_BDR_STRONG if lv == 1.0 else C_GRID)
    for i in range(6):
        draw.line([(rcx, rcy), pt(i, 1.0)], fill=C_GRID, width=2)

    grow = clamp(sp, 0.08, 1.15)
    data_pts = []
    for i, a in enumerate(axes):
        val = (float(a["score"]) / 100.0) if (a.get("has_data") and a.get("score") is not None) else 0.12
        data_pts.append(pt(i, clamp(val * grow, 0.08, 1.0)))

    # Soft blue polygon fill + crisp cobalt outline
    draw.polygon(data_pts, fill=C_BLUE_SOFT, outline=C_BLUE)
    draw.line(data_pts + [data_pts[0]], fill=C_BLUE, width=6, joint="curve")
    for i, (px, py) in enumerate(data_pts):
        draw.ellipse([px - 11, py - 11, px + 11, py + 11], fill=C_BLUE, outline=(255, 255, 255), width=4)

    # Axis labels
    for i, a in enumerate(axes):
        ang = -math.pi / 2.0 + (i * 2.0 * math.pi) / 6.0
        lx = rcx + math.cos(ang) * (rad + 108)
        ly = rcy + math.sin(ang) * (rad + 82)
        lbl = a["label_zh"]
        sc_str = f"{a['score']:.0f}" if a.get("has_data") else "N/A"
        lw = text_w(draw, lbl, FONTS["sm_semi"])
        vw = text_w(draw, sc_str, FONTS["md_mono"])
        draw.text((lx - lw * 0.5, ly - 28), lbl, font=FONTS["sm_semi"], fill=C_HEAD)
        draw.text((lx - vw * 0.5, ly + 4), sc_str, font=FONTS["md_mono"], fill=C_BLUE)

    # 3 Receipt tiles (use true max |Δwin_prob| across all highlights for honesty)
    ry = cy1 - 310
    draw.line([(cx0 + 48, ry - 26), (cx1 - 48, ry - 26)], fill=C_BDR, width=2)
    hls = spec.get("highlights") or []
    max_wp_swing = max([float(h.get("delta_win_prob", 0.0)) for h in hls], default=0.0)
    top_sw = spec.get("top_swing") or {}
    swing_val_txt = f"Δ{max_wp_swing*100:.1f}%" if max_wp_swing >= 0.02 else f"RISK {float(top_sw.get('danger_index', 0))*100:.0f}%"
    receipts = [
        ("MAX SWING" if max_wp_swing >= 0.02 else "PEAK RISK", swing_val_txt),
        ("EVENTS", f"{len(spec['events'])}"),
        ("CAPTURE", "RESIM" if spec["meta"]["replay_capture_mode"] == "deterministic_resim" else "LOCKSTEP"),
    ]
    tw = (cx1 - cx0 - 96 - 40) / 3.0
    for ri, (lbl, val) in enumerate(receipts):
        rx = cx0 + 48 + ri * (tw + 20)
        draw.rounded_rectangle([rx, ry, rx + tw, ry + 130], radius=22, fill=C_BG, outline=C_BDR, width=2)
        draw.text((rx + 24, ry + 22), lbl, font=FONTS["xs_mono"], fill=C_MUTED)
        draw.text((rx + 24, ry + 62), val, font=FONTS["lg"], fill=C_HEAD)

    # Deep-link CTA pill (truncate FIRST, then measure & center cleanly so long game_id NEVER overflows!)
    draw.rounded_rectangle([cx0 + 48, cy1 - 134, cx1 - 48, cy1 - 46], radius=24, fill=C_PRIMARY)
    cta_raw = f"REPLAY · {spec['deep_link']}"
    cta_font = FONTS["xxs_mono"] if text_w(draw, cta_raw, FONTS["sm_mono"]) > 820 else FONTS["sm_mono"]
    cta = truncate_text(draw, cta_raw, cta_font, 820)
    ctw = text_w(draw, cta, cta_font)
    cy_txt = cy1 - 101 if cta_font == FONTS["xxs_mono"] else cy1 - 106
    draw.text((W * 0.5 - ctw * 0.5, cy_txt), cta, font=cta_font, fill=(255, 255, 255))

def draw_footer(draw, spec, frame_idx):
    fps = spec["fps"]
    t_s = frame_idx / float(fps)
    fy = 1712
    draw.line([(48, fy), (1032, fy)], fill=C_BDR, width=2)
    draw.text((48, fy + 34), "MotionArena v3 · Zero-Glue Compiler", font=FONTS["sm_semi"], fill=C_HEAD)
    draw.text((48, fy + 76), "motionarena.match_replay.v2 · $0 SVG ARENA POWER", font=FONTS["xs_mono"], fill=C_MUTED)

    # Crisp reactive audio meter bars (single master clock synchronized)
    bx_start = 780
    for bi in range(16):
        amp = 0.25 + 0.72 * abs(math.sin(t_s * 5.2 + bi * 0.55)) * (0.65 + 0.35 * math.cos(t_s * 2.1 + bi * 0.22))
        bh = 12 + int(amp * 56)
        bx = bx_start + bi * 16
        draw.rounded_rectangle([bx, fy + 94 - bh, bx + 9, fy + 94], radius=4, fill=C_BLUE if bi < 10 else C_BDR_STRONG)

def render_cover(spec, cover_path, cover240_path):
    img = Image.new("RGB", (W, H), C_BG)
    draw = ImageDraw.Draw(img)
    meta = spec["meta"]
    top_sw = spec.get("top_swing") or {}
    actors = meta.get("actors") or [{"model_id": "Arena Model"}]
    m0 = actors[0]["model_id"]
    m1 = actors[1]["model_id"] if len(actors) >= 2 else ""

    # Clean white architectural cover (high contrast even at 240px!)
    draw.rectangle([0, 0, W, 18], fill=C_BLUE)
    draw.rounded_rectangle([54, 62, 540, 126], radius=32, fill=C_PRIMARY)
    draw.text((88, 78), "MOTIONARENA · LIVE TRACE", font=FONTS["xs_mono"], fill=(255, 255, 255))

    # Giant dramatic model headline
    draw.text((54, 178), truncate_text(draw, m0, FONTS["cover_xl"], 972), font=FONTS["cover_xl"], fill=C_HEAD)
    if m1:
        draw.text((54, 294), "VS", font=FONTS["xl_mono"], fill=C_RED)
        draw.text((152, 290), truncate_text(draw, m1, FONTS["cover_lg"], 870), font=FONTS["cover_lg"], fill=C_BLUE)

    # Game title
    draw.text((54, 412), truncate_text(draw, meta.get("title_zh") or meta.get("game_id"), FONTS["lg"], 972), font=FONTS["lg"], fill=C_BODY)

    # Giant peak swing stat badge (honestly picks largest |Δwin_prob| highlight across full match)
    hls = spec.get("highlights") or []
    best_wp_hl = max(hls, key=lambda h: float(h.get("delta_win_prob", 0.0))) if hls else (spec.get("top_swing") or {})
    dw = float(best_wp_hl.get("delta_win_prob", 0.0)) * 100.0
    stat_label = "PEAK SWING" if dw >= 2.0 else "PEAK RISK"
    stat_val = f"Δ{dw:.1f}%" if dw >= 2.0 else f"{float(best_wp_hl.get('danger_index', 0.5))*100:.0f}%"
    draw.rounded_rectangle([54, 514, 1026, 744], radius=34, fill=C_RED if dw >= 10.0 else C_PRIMARY)
    draw.text((100, 548), stat_label, font=FONTS["sm_mono"], fill=(254, 226, 226) if dw >= 10.0 else (209, 213, 219))
    draw.text((96, 586), stat_val, font=FONTS["cover_num"], fill=(255, 255, 255))
    draw.text((620, 622), "实测回放高光", font=FONTS["xl"], fill=(255, 255, 255))

    # Mini Telemetry Pulse card on pure white cover (smooth rounded curve joints!)
    gx0, gy0, gx1, gy1 = 54, 800, 1026, 1370
    draw.rounded_rectangle([gx0, gy0, gx1, gy1], radius=34, fill=C_SURF, outline=C_BDR_STRONG, width=3)
    wp_vals = [float(s.get("win_prob", 0.5)) for s in spec["series"]]
    pts = build_smooth_points(wp_vals, gx0 + 48, gx1 - 48, gy0 + 80, gy1 - 80, count=120)
    poly = pts + [(pts[-1][0], gy1 - 60), (pts[0][0], gy1 - 60)]
    draw.polygon(poly, fill=C_BLUE_WASH)
    draw.line(pts, fill=C_BLUE, width=12, joint="curve")
    # Mark peak
    n = max(1, len(spec["series"]))
    pidx = int(round(clamp((best_wp_hl.get("peak_idx", 0)) / max(1, n - 1)) * (len(pts) - 1)))
    ppx, ppy = pts[pidx]
    draw.ellipse([ppx - 34, ppy - 34, ppx + 34, ppy + 34], fill=C_RED_SOFT)
    draw.ellipse([ppx - 18, ppy - 18, ppx + 18, ppy + 18], fill=C_RED, outline=(255, 255, 255), width=5)

    # Bottom quote + deep-link
    top_hl = best_wp_hl if isinstance(best_wp_hl, dict) else {}
    quote = sanitize_glyphs(top_hl.get("thought_summary") or meta.get("title_zh") or "")
    q_lines = wrap_text(draw, quote, FONTS["xl"], 940, max_lines=2)
    qy = 1435
    for ln in q_lines:
        draw.text((58, qy), ln, font=FONTS["xl"], fill=C_HEAD)
        qy += 74

    draw.rounded_rectangle([54, 1680, 1026, 1796], radius=28, fill=C_PILL, outline=C_BDR_STRONG, width=2)
    dl = truncate_text(draw, spec["deep_link"], FONTS["md_mono"], 900)
    dw_t = text_w(draw, dl, FONTS["md_mono"])
    draw.text((W * 0.5 - dw_t * 0.5, 1720), dl, font=FONTS["md_mono"], fill=C_HEAD)

    draw.text((54, 1834), "60FPS · BT.709 · ZERO PER-GAME GLUE", font=FONTS["xs_mono"], fill=C_MUTED)

    if cover_path:
        os.makedirs(os.path.dirname(os.path.abspath(cover_path)), exist_ok=True)
        img.save(cover_path, format="PNG")

    if cover240_path:
        # 240px mobile feed simulation card so readability is auditable at actual feed width!
        thumb_w = 240
        thumb_h = int(round(H * (thumb_w / float(W))))
        thumb = img.resize((thumb_w, thumb_h), Image.Resampling.LANCZOS)
        sim = Image.new("RGB", (560, thumb_h + 120), C_SURF)
        sd = ImageDraw.Draw(sim)
        sd.rounded_rectangle([24, 24, 536, thumb_h + 96], radius=20, fill=C_BG, outline=C_BDR, width=2)
        sim.paste(thumb, (48, 60))
        sd.rounded_rectangle([47, 59, 48 + thumb_w + 1, 60 + thumb_h + 1], outline=C_BDR_STRONG, width=1)
        sd.text((314, 72), "240px FEED", font=FONTS["xs_mono"], fill=C_MUTED)
        sd.text((314, 108), "READABILITY", font=FONTS["xs_mono"], fill=C_HEAD)
        sd.text((314, 156), f"{thumb_w} x {thumb_h}", font=FONTS["sm_mono"], fill=C_BLUE)
        sd.text((314, 208), truncate_text(sd, m0, FONTS["sm_semi"], 200), font=FONTS["sm_semi"], fill=C_HEAD)
        if m1:
            sd.text((314, 244), "vs " + truncate_text(sd, m1, FONTS["xs"], 170), font=FONTS["xs"], fill=C_BODY)
        sd.text((314, 300), stat_val, font=FONTS["lg"], fill=C_RED if dw >= 10.0 else C_PRIMARY)
        sd.text((314, 360), "PURE WHITE", font=FONTS["xs_mono"], fill=C_MUTED)
        sd.text((314, 388), "ZERO AI SLOP", font=FONTS["xs_mono"], fill=C_MUTED)
        os.makedirs(os.path.dirname(os.path.abspath(cover240_path)), exist_ok=True)
        sim.save(cover240_path, format="PNG")

def main():
    job_path = sys.argv[1]
    with open(job_path, "r", encoding="utf-8") as f:
        spec = json.load(f)

    mode = spec.get("mode", "video")
    if mode == "cover":
        render_cover(spec, spec.get("cover_path"), spec.get("cover240_path"))
        return

    series = spec["series"]
    events = spec["events"]
    for i, ev in enumerate(events):
        ev["_idx"] = i
    segments = spec["segments"]
    total_frames = int(spec["total_frames"])
    fps = int(spec["fps"])

    # Precompute smooth Catmull-Rom curves once
    gx0, gy0, gx1, gy1 = 48 + 40, 368 + 100, 1032 - 40, 1020 - 128
    wp_vals = [float(s.get("win_prob", 0.5)) for s in series]
    sc_vals = [float(s.get("score_norm", 0.5)) for s in series]
    spec["_wp_pts"] = build_smooth_points(wp_vals, gx0, gx1, gy0, gy1, count=160)
    spec["_sc_pts"] = build_smooth_points(sc_vals, gx0, gx1, gy0, gy1, count=160)

    out = sys.stdout.buffer
    seg_ptr = 0
    n_seg = len(segments)
    n_ev = max(1, len(events))

    for frame_idx in range(total_frames):
        while seg_ptr < n_seg - 1 and frame_idx > segments[seg_ptr]["end_frame"]:
            seg_ptr += 1
        seg = segments[seg_ptr]
        local_p = clamp((frame_idx - seg["start_frame"]) / max(1, seg["duration_frames"] - 1))
        global_p = frame_idx / float(max(1, total_frames - 1))

        # Map master clock to event index smoothly inside current segment
        ev_lo = int(seg.get("event_start_idx", 0))
        ev_hi = int(seg.get("event_end_idx", n_ev - 1))
        ev_pos = lerp(ev_lo, ev_hi, ease_in_out_cubic(local_p)) if seg["kind"] != "end_card" else float(n_ev - 1)
        cur_idx_frac = clamp(ev_pos / max(1, n_ev - 1))
        cur_ev_idx = int(clamp(round(ev_pos), 0, n_ev - 1))
        cur_event = events[cur_ev_idx]
        cur_sample = sample_series(series, cur_idx_frac)

        img = Image.new("RGB", (W, H), C_BG)
        draw = ImageDraw.Draw(img)

        draw_top_header(draw, spec, global_p, seg)
        if seg["kind"] == "end_card":
            draw_end_card(draw, spec, seg, frame_idx)
        else:
            draw_matchup_header(draw, spec, cur_event, cur_sample, frame_idx / float(fps))
            draw_telemetry_chart(draw, img, spec, cur_idx_frac, cur_sample, seg, frame_idx)
            draw_action_thought_card(draw, spec, cur_event, cur_sample, seg, frame_idx)
        draw_footer(draw, spec, frame_idx)

        out.write(img.tobytes())
    out.flush()

if __name__ == "__main__":
    main()
`;

const PYTHON_CONTACT_SCRIPT = String.raw`
import json
import os
import sys
from PIL import Image, ImageDraw, ImageFont

def load_font(size, bold=False):
    pf = "/System/Library/AssetsV2/com_apple_MobileAsset_Font8/86ba2c91f017a3749571a82f2c6d890ac7ffb2fb.asset/AssetData/PingFang.ttc"
    cands = [
        (pf, 11 if bold else 3),
        ("/System/Library/Fonts/Hiragino Sans GB.ttc", 2 if bold else 0),
        ("/System/Library/Fonts/STHeiti Medium.ttc", 0),
    ]
    for p, idx in cands:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size, index=idx)
            except Exception:
                continue
    return ImageFont.load_default()

def main():
    cfg = json.load(open(sys.argv[1], "r", encoding="utf-8"))
    frames = cfg["frames"]
    out_path = cfg["out_path"]
    title = cfg.get("title", "MotionArena Contact Sheet")
    cols, rows = 3, 2
    tw, th = 540, 960
    pad = 28
    hdr = 92
    cw = cols * tw + (cols + 1) * pad
    ch = hdr + rows * (th + 54) + (rows + 1) * pad
    canvas = Image.new("RGB", (cw, ch), (255, 255, 255))
    draw = ImageDraw.Draw(canvas)
    f_title = load_font(34, bold=True)
    f_lbl = load_font(22, bold=True)
    f_sub = load_font(20, bold=False)

    draw.text((pad, 26), title, font=f_title, fill=(32, 33, 35))
    draw.line([(pad, hdr - 8), (cw - pad, hdr - 8)], fill=(229, 231, 235), width=2)

    for i, item in enumerate(frames[:6]):
        col, row = i % cols, i // cols
        x = pad + col * (tw + pad)
        y = hdr + pad + row * (th + 54 + pad)
        draw.rounded_rectangle([x - 2, y - 2, x + tw + 2, y + th + 48], radius=16, fill=(249, 249, 249), outline=(229, 231, 235), width=2)
        im = Image.open(item["path"]).convert("RGB").resize((tw, th), Image.Resampling.LANCZOS)
        canvas.paste(im, (x, y))
        lbl = item.get("label", f"F{i+1}")
        ts = f"{item.get('t_s', 0):.2f}s"
        draw.text((x + 14, y + th + 10), lbl, font=f_lbl, fill=(32, 33, 35))
        bb = draw.textbbox((0, 0), ts, font=f_sub)
        draw.text((x + tw - 14 - (bb[2] - bb[0]), y + th + 12), ts, font=f_sub, fill=(37, 99, 235))

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    canvas.save(out_path, format="PNG")

if __name__ == "__main__":
    main()
`;

function buildDeepLink(meta) {
  const g = encodeURIComponent(String(meta.game_id || "arena"));
  const s = meta.seed !== undefined && meta.seed !== null ? `&seed=${encodeURIComponent(String(meta.seed))}` : "";
  return `?game=${g}${s}&ghost=1`;
}

export async function renderCoverAnd240({ replayV2, highlights, clipPlan, sixAxes, coverPath, cover240Path }) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ma-cover-"));
  const scriptPath = path.join(tmpDir, "render.py");
  const specPath = path.join(tmpDir, "spec.json");
  try {
    fs.writeFileSync(scriptPath, PYTHON_RENDER_SCRIPT, "utf8");
    const spec = {
      mode: "cover",
      meta: replayV2.meta,
      series: highlights.telemetry_series || [],
      highlights: highlights.highlights || [],
      top_swing: highlights.top_swing || null,
      six_axes: sixAxes,
      deep_link: buildDeepLink(replayV2.meta),
      cover_path: coverPath || null,
      cover240_path: cover240Path || null
    };
    fs.writeFileSync(specPath, JSON.stringify(spec), "utf8");
    const res = spawnSync("python3", [scriptPath, specPath], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
    if (res.status !== 0) {
      throw new Error(`Cover renderer failed (rc=${res.status}): ${res.stderr || res.stdout}`);
    }
    return { coverPath: coverPath || null, cover240Path: cover240Path || null };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export async function renderFramesAndEncodeMp4({
  replayV2,
  highlights,
  clipPlan,
  sixAxes,
  outMp4Path,
  audioPath = null
}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ma-render-"));
  const scriptPath = path.join(tmpDir, "render.py");
  const specPath = path.join(tmpDir, "spec.json");
  fs.mkdirSync(path.dirname(path.resolve(outMp4Path)), { recursive: true });

  const spec = {
    mode: "video",
    fps: clipPlan.fps || 60,
    total_frames: clipPlan.total_frames,
    meta: replayV2.meta,
    events: replayV2.events,
    series: highlights.telemetry_series || [],
    highlights: highlights.highlights || [],
    top_swing: highlights.top_swing || null,
    segments: clipPlan.segments,
    six_axes: sixAxes,
    deep_link: buildDeepLink(replayV2.meta)
  };

  try {
    fs.writeFileSync(scriptPath, PYTHON_RENDER_SCRIPT, "utf8");
    fs.writeFileSync(specPath, JSON.stringify(spec), "utf8");

    const t0 = Date.now();
    const ffmpegArgs = [
      "-hide_banner", "-y",
      "-f", "rawvideo",
      "-pix_fmt", "rgb24",
      "-s", "1080x1920",
      "-r", String(spec.fps),
      "-i", "pipe:0"
    ];

    if (audioPath && fs.existsSync(audioPath)) {
      ffmpegArgs.push("-i", path.resolve(audioPath));
    }

    ffmpegArgs.push(
      "-map", "0:v:0"
    );
    if (audioPath && fs.existsSync(audioPath)) {
      ffmpegArgs.push("-map", "1:a:0");
    }

    // Strict H.264 yuv420p, 60/1 CFR, BT.709 color tags, +faststart
    ffmpegArgs.push(
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-crf", "20",
      "-pix_fmt", "yuv420p",
      "-r", String(spec.fps),
      "-fps_mode", "cfr",
      "-g", String(spec.fps * 2),
      "-color_primaries", "bt709",
      "-color_trc", "bt709",
      "-colorspace", "bt709",
      "-color_range", "tv",
      "-bsf:v", "h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1:video_full_range_flag=0"
    );

    if (audioPath && fs.existsSync(audioPath)) {
      ffmpegArgs.push(
        "-c:a", "aac",
        "-ac", "2",
        "-ar", "48000",
        "-b:a", "192k",
        "-shortest"
      );
    } else {
      ffmpegArgs.push("-an");
    }

    ffmpegArgs.push(
      "-movflags", "+faststart",
      "-t", String(clipPlan.duration_sec),
      path.resolve(outMp4Path)
    );

    const py = spawn("python3", [scriptPath, specPath], { stdio: ["ignore", "pipe", "pipe"] });
    const ff = spawn(FFMPEG_BIN, ffmpegArgs, { stdio: ["pipe", "ignore", "pipe"] });

    let pyErr = "";
    let ffErr = "";
    py.stderr.on("data", (d) => { pyErr += d.toString(); });
    ff.stderr.on("data", (d) => { ffErr += d.toString(); });

    py.stdout.pipe(ff.stdin);
    // Avoid unhandled EPIPE if ffmpeg exits slightly early (e.g. -shortest)
    ff.stdin.on("error", () => {});

    const [pyCode, ffCode] = await Promise.all([
      new Promise((resolve, reject) => {
        py.on("error", reject);
        py.on("close", (code) => resolve(code));
      }),
      new Promise((resolve, reject) => {
        ff.on("error", reject);
        ff.on("close", (code) => resolve(code));
      })
    ]);

    if (ffCode !== 0) {
      throw new Error(`ffmpeg encode failed (rc=${ffCode}): ${ffErr.slice(-1200)}`);
    }
    if (pyCode !== 0 && !ffErr.includes("frame=")) {
      throw new Error(`python frame renderer failed (rc=${pyCode}): ${pyErr.slice(-1200)}`);
    }

    const elapsedMs = Date.now() - t0;
    return {
      outMp4Path: path.resolve(outMp4Path),
      total_frames: spec.total_frames,
      fps: spec.fps,
      elapsed_ms: elapsedMs
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export async function renderContactSheet({ mp4Path, timestampsS, outPath, title = "MotionArena Contact Sheet", labels = [] }) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ma-cs-"));
  const scriptPath = path.join(tmpDir, "contact.py");
  const cfgPath = path.join(tmpDir, "cfg.json");
  try {
    const defaultLabels = ["01 HOOK", "02 H1", "03 PEAK", "04 H2", "05 H3", "06 ARENA POWER"];
    const frames = [];
    for (let i = 0; i < Math.min(6, timestampsS.length); i++) {
      const t = Number(timestampsS[i]);
      const fp = path.join(tmpDir, `f_${i}.png`);
      const ex = spawnSync(FFMPEG_BIN, [
        "-hide_banner", "-y", "-ss", t.toFixed(3), "-i", path.resolve(mp4Path),
        "-frames:v", "1", fp
      ], { encoding: "utf8" });
      if (ex.status !== 0 || !fs.existsSync(fp)) {
        throw new Error(`Failed to extract contact sheet frame ${i} at ${t}s: ${ex.stderr}`);
      }
      frames.push({ path: fp, t_s: t, label: labels[i] || defaultLabels[i] || `F${i + 1}` });
    }
    fs.writeFileSync(scriptPath, PYTHON_CONTACT_SCRIPT, "utf8");
    fs.writeFileSync(cfgPath, JSON.stringify({ frames, out_path: path.resolve(outPath), title }), "utf8");
    const res = spawnSync("python3", [scriptPath, cfgPath], { encoding: "utf8" });
    if (res.status !== 0) {
      throw new Error(`Contact sheet assembly failed: ${res.stderr || res.stdout}`);
    }
    return path.resolve(outPath);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export function extractQaFrames({ mp4Path, timestampsS, outDir, slug }) {
  fs.mkdirSync(outDir, { recursive: true });
  const framePaths = [];
  for (let i = 0; i < timestampsS.length; i++) {
    const t = Number(timestampsS[i]);
    const fp = path.join(outDir, `${slug}.qa_f${i + 1}.png`);
    const ex = spawnSync(FFMPEG_BIN, [
      "-hide_banner", "-y", "-ss", t.toFixed(3), "-i", path.resolve(mp4Path),
      "-frames:v", "1", fp
    ], { encoding: "utf8" });
    if (ex.status === 0 && fs.existsSync(fp)) {
      framePaths.push(fp);
    }
  }
  return framePaths;
}

export function probeMp4(mp4Path) {
  const res = spawnSync(FFPROBE_BIN, [
    "-v", "error", "-print_format", "json", "-show_format", "-show_streams", path.resolve(mp4Path)
  ], { encoding: "utf8" });
  if (res.status !== 0) {
    throw new Error(`ffprobe failed: ${res.stderr}`);
  }
  const data = JSON.parse(res.stdout);
  const vStream = (data.streams || []).find((s) => s.codec_type === "video") || null;
  const aStreams = (data.streams || []).filter((s) => s.codec_type === "audio");
  const aStream = aStreams[0] || null;
  const stat = fs.statSync(mp4Path);
  return {
    width: vStream ? Number(vStream.width) : 0,
    height: vStream ? Number(vStream.height) : 0,
    codec_name: vStream?.codec_name || null,
    pix_fmt: vStream?.pix_fmt || null,
    r_frame_rate: vStream?.r_frame_rate || null,
    avg_frame_rate: vStream?.avg_frame_rate || null,
    color_primaries: vStream?.color_primaries || null,
    color_transfer: vStream?.color_transfer || null,
    color_space: vStream?.color_space || null,
    color_range: vStream?.color_range || null,
    audio_stream_count: aStreams.length,
    audio_codec: aStream?.codec_name || null,
    audio_channels: aStream ? Number(aStream.channels) : 0,
    audio_sample_rate: aStream ? Number(aStream.sample_rate) : 0,
    duration_s: data.format?.duration ? Number(Number(data.format.duration).toFixed(3)) : 0,
    size_bytes: stat.size
  };
}
