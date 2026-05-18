"""Background templates for video composition.

PNG gradients generated on demand and cached. Vertical 1080x1920 — fits
Instagram Reels / TikTok / Stories nicely.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageFilter


W, H = 1080, 1920
CACHE_DIR = Path(os.environ.get("TEMPLATE_CACHE", "data/templates"))
CACHE_DIR.mkdir(parents=True, exist_ok=True)


@dataclass(frozen=True)
class Template:
    id: str
    label: str
    a: tuple[int, int, int]
    b: tuple[int, int, int]


TEMPLATES: list[Template] = [
    Template("sunset", "Sunset", (255, 154, 60), (220, 50, 110)),
    Template("ocean", "Ocean", (60, 200, 220), (10, 60, 180)),
    Template("forest", "Forest", (130, 200, 80), (10, 80, 60)),
    Template("lavender", "Lavender", (200, 160, 240), (90, 60, 180)),
    Template("midnight", "Midnight", (40, 60, 120), (10, 10, 30)),
    Template("sand", "Sand", (250, 220, 170), (190, 130, 80)),
    Template("blossom", "Blossom", (255, 200, 220), (220, 70, 130)),
    Template("ember", "Ember", (255, 90, 50), (90, 10, 10)),
]


def list_templates() -> list[dict]:
    out = []
    for t in TEMPLATES:
        out.append(
            {
                "id": t.id,
                "label": t.label,
                "preview_url": f"/templates/{t.id}/preview",
                "image_url": f"/templates/{t.id}/full",
            }
        )
    return out


def get_template(template_id: str) -> Template | None:
    return next((t for t in TEMPLATES if t.id == template_id), None)


def _render(t: Template, size: tuple[int, int]) -> Image.Image:
    w, h = size
    base = Image.new("RGB", (w, h), t.a)
    pix = base.load()
    for y in range(h):
        f = y / max(1, h - 1)
        r = int(t.a[0] * (1 - f) + t.b[0] * f)
        g = int(t.a[1] * (1 - f) + t.b[1] * f)
        b = int(t.a[2] * (1 - f) + t.b[2] * f)
        for x in range(w):
            pix[x, y] = (r, g, b)
    # subtle vignette
    overlay = Image.new("L", (w, h), 0)
    od = ImageDraw.Draw(overlay)
    od.ellipse(
        (-int(w * 0.1), -int(h * 0.1), int(w * 1.1), int(h * 1.1)),
        fill=255,
    )
    overlay = overlay.filter(ImageFilter.GaussianBlur(radius=int(min(w, h) * 0.15)))
    dark = Image.new("RGB", (w, h), (0, 0, 0))
    base = Image.composite(base, dark, overlay)
    return base


def _path_full(template_id: str) -> Path:
    return CACHE_DIR / f"{template_id}-{W}x{H}.png"


def _path_preview(template_id: str) -> Path:
    return CACHE_DIR / f"{template_id}-360x640.png"


def get_full_path(template_id: str) -> Path | None:
    t = get_template(template_id)
    if not t:
        return None
    p = _path_full(template_id)
    if not p.exists():
        img = _render(t, (W, H))
        img.save(p, format="PNG", optimize=True)
    return p


def get_preview_path(template_id: str) -> Path | None:
    t = get_template(template_id)
    if not t:
        return None
    p = _path_preview(template_id)
    if not p.exists():
        img = _render(t, (360, 640))
        img.save(p, format="PNG", optimize=True)
    return p


def render_with_label(
    template_id: str,
    label: str,
    sublabel: str | None = None,
) -> Path:
    """Render the template with the language label baked in. One-off, not cached."""
    t = get_template(template_id)
    if not t:
        raise ValueError(f"unknown template: {template_id!r}")
    img = _render(t, (W, H)).convert("RGBA")
    drawn = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(drawn)

    font_main = _font(96)
    font_sub = _font(46)

    text = label.upper()
    bbox = d.textbbox((0, 0), text, font=font_main)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    x = (W - tw) // 2
    y = int(H * 0.62)
    d.rectangle(
        (x - 40, y - 30, x + tw + 40, y + th + 30),
        fill=(0, 0, 0, 130),
    )
    d.text((x, y), text, font=font_main, fill=(255, 255, 255, 255))

    if sublabel:
        bbox2 = d.textbbox((0, 0), sublabel, font=font_sub)
        sw = bbox2[2] - bbox2[0]
        d.text(
            ((W - sw) // 2, y + th + 50),
            sublabel,
            font=font_sub,
            fill=(255, 255, 255, 220),
        )

    out = Image.alpha_composite(img, drawn).convert("RGB")
    p = CACHE_DIR / f"label-{template_id}-{abs(hash((label, sublabel))) % 10**8}.png"
    out.save(p, format="PNG", optimize=True)
    return p


def _font(size: int) -> ImageFont.ImageFont:
    candidates = [
        "/System/Library/Fonts/SFNS.ttf",
        "/System/Library/Fonts/SFNSDisplay.ttf",
        "/System/Library/Fonts/HelveticaNeue.ttc",
        "/Library/Fonts/Arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size=size)
            except Exception:
                continue
    return ImageFont.load_default()


def fit_uploaded_background(src_bytes: bytes) -> Path:
    """Take an uploaded image and produce a 1080x1920 PNG (cover/crop)."""
    img = Image.open(BytesIO(src_bytes)).convert("RGB")
    iw, ih = img.size
    target_aspect = W / H
    cur_aspect = iw / ih
    if cur_aspect > target_aspect:
        new_w = int(ih * target_aspect)
        offset = (iw - new_w) // 2
        img = img.crop((offset, 0, offset + new_w, ih))
    else:
        new_h = int(iw / target_aspect)
        offset = (ih - new_h) // 2
        img = img.crop((0, offset, iw, offset + new_h))
    img = img.resize((W, H), Image.LANCZOS)
    p = CACHE_DIR / f"upload-{abs(hash(src_bytes)) % 10**12}.png"
    img.save(p, format="PNG", optimize=True)
    return p
