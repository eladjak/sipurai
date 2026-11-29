"""Artwork composition and Hebrew typography for the print edition."""

from dataclasses import dataclass, replace
from functools import lru_cache
from hashlib import file_digest, sha256
from html import escape
from io import BytesIO
import json
from math import ceil, floor
from pathlib import Path

from PIL import Image, ImageCms, ImageDraw, ImageEnhance, ImageFont, ImageOps
import qrcode

from layout import BINDING_SAFE_MM, DPI, SAFE_MM, CaptionStyle, Edition, Geometry, Page, Scene

FONT_DIR = Path(__file__).with_name("fonts")
BODY = FONT_DIR / "DavidLibre-Medium.ttf"
DISPLAY = FONT_DIR / "Rubik.ttf"
FRIENDLY = FONT_DIR / "Fredoka.ttf"
PT_PER_MM = 72 / 25.4
INK, CREAM, PAPER = "#24243b", "#fff4e1", "#f5e8d7"
NIGHT, GOLD = "#262743", "#f7ce89"
# Reuse the approved vector artwork in both proof previews and PDF output.
BRAND_DIR = Path(__file__).with_name("brand")
LOGO = (BRAND_DIR / "moon-book-light-symbol.svg").read_text(encoding="utf-8")
DARK_LOGO = (BRAND_DIR / "moon-book-dark-symbol.svg").read_text(encoding="utf-8")
FACE_CATALOG = json.loads(Path(__file__).with_name("face_regions.json").read_text(encoding="utf-8"))
FACE_PADDING_MM = 5.0

Rect = tuple[float, float, float, float]


def intersect(a: Rect, b: Rect) -> Rect | None:
    x, y = max(a[0], b[0]), max(a[1], b[1])
    right, bottom = min(a[0] + a[2], b[0] + b[2]), min(a[1] + a[3], b[1] + b[3])
    return (x, y, right - x, bottom - y) if right > x and bottom > y else None


def padded(box: Rect, margin: float) -> Rect:
    x, y, w, h = box
    return x - margin, y - margin, w + 2 * margin, h + 2 * margin


def safe(footprint: Rect, faces: tuple[Rect, ...]) -> bool:
    return all(intersect(footprint, padded(face, FACE_PADDING_MM)) is None for face in faces)


def includes(outer: Rect, inner: Rect) -> bool:
    x, y, w, h = outer
    a, b, c, d = inner
    return x <= a and y <= b and a + c <= x + w and b + d <= y + h


def panoramic(pixels: tuple[int, int], width: float, height: float) -> bool:
    raw_w, raw_h = pixels
    return 0.82 <= (raw_w / raw_h) / (width / height) <= 1.24


@dataclass(frozen=True)
class Crop:
    source: Rect
    size: tuple[float, float]

    def project(self, faces: tuple[Rect, ...], pixels: tuple[int, int]) -> tuple[Rect, ...]:
        x, y, w, h = self.source
        sw, sh = pixels
        dx, dy = self.size[0] / w, self.size[1] / h
        return tuple(((a * sw - x) * dx, (b * sh - y) * dy, c * sw * dx, d * sh * dy)
                     for a, b, c, d in faces)


@dataclass(frozen=True)
class TextBox:
    x: float
    y: float
    width: float
    height: float
    size: int
    lines: tuple[str, ...]
    name: str

    @property
    def rect(self) -> Rect:
        return self.x, self.y, self.width, self.height

    def evidence(self) -> dict:
        return {"role": self.name, "boxMm": [round(n, 3) for n in
                (self.x, self.y, self.width, self.height)], "fontPt": self.size,
                "lines": list(self.lines)}


def px(mm: float) -> int:
    return ceil(mm * DPI / 25.4)


@lru_cache(maxsize=64)
def font(path: Path, points: int) -> ImageFont.FreeTypeFont:
    result = ImageFont.truetype(path, points * 4, layout_engine=ImageFont.Layout.RAQM)
    if path == DISPLAY:
        result.set_variation_by_axes([650])
    return result


def text_width(value: str, points: int, path: Path) -> float:
    # Oversampled HarfBuzz measurement for the same RTL fonts used in the PDF.
    return font(path, points).getlength(value, direction="rtl") / (4 * PT_PER_MM)


def balanced_lines(value: str, points: int, width: float, max_lines: int,
                   path: Path) -> tuple[str, ...] | None:
    paragraphs = [part for part in value.splitlines() if part.strip()]
    if len(paragraphs) > 1:
        laid_out: list[str] = []
        for paragraph in paragraphs:
            remaining = max_lines - len(laid_out)
            current = balanced_lines(paragraph, points, width, remaining, path) if remaining else None
            if current is None:
                return None
            laid_out.extend(current)
        return tuple(laid_out)
    words = value.split()
    if not words:
        return None
    if len(words) > max_lines * 15:
        return None
    if text_width(" ".join(words), points, path) <= width:
        return (" ".join(words),)

    @lru_cache(maxsize=None)
    def line(start: int, stop: int) -> tuple[str, float]:
        text = " ".join(words[start:stop])
        return text, text_width(text, points, path)

    @lru_cache(maxsize=None)
    def fitting_ends(start: int, count: int) -> tuple[int, ...]:
        # Reserve at least two words for every subsequent line. Only the
        # opening line can contain a single word.
        earliest = start + (1 if start == 0 else 2)
        latest = len(words) - 2 * (count - 1)
        if count == 1:
            return (latest,) if earliest <= latest and line(start, latest)[1] <= width else ()
        return tuple(end for end in range(earliest, latest + 1)
                     if line(start, end)[1] <= width and fitting_ends(end, count - 1))

    for count in range(2, min(max_lines, len(words)) + 1):
        best_cost = float("inf")
        best_lines = None

        def search(start: int, remaining: int, lines: tuple[str, ...],
                   narrowest: float, widest: float, penalty: float) -> None:
            nonlocal best_cost, best_lines
            if remaining == 0:
                best_cost, best_lines = widest - narrowest + penalty, lines
                return
            for end in fitting_ends(start, remaining):
                text, measured = line(start, end)
                smallest = min(narrowest, measured)
                largest = max(widest, measured)
                cost = width if start == 0 and end == 1 else penalty
                # The width difference can only grow as more lines are added.
                if largest - smallest + cost < best_cost:
                    search(end, remaining - 1, (*lines, text), smallest, largest, cost)

        search(0, count, (), float("inf"), 0, 0)
        if best_lines:
            return best_lines
    return None


def fit(value: str, maximum: int, minimum: int, width: float, height: float,
        max_lines: int, path: Path, name: str) -> tuple[int, tuple[str, ...], float]:
    for points in range(maximum, minimum - 1, -1):
        lines = balanced_lines(value, points, width - 1.5, max_lines, path)
        if lines:
            used = points / PT_PER_MM * 1.31 * len(lines)
            if used <= height:
                return points, lines, used
    raise ValueError(f"{name} does not fit its safe area at {minimum} pt")


def mm_box(x: float, y: float, w: float, h: float) -> str:
    return f"left:{x:.5f}mm;top:{y:.5f}mm;width:{w:.5f}mm;height:{h:.5f}mm"


def block(box: TextBox, *, color: str = INK, align: str = "center",
          display: bool = False, extra: str = "", friendly: bool = False) -> str:
    content = "".join(f"<div>{escape(line)}</div>" for line in box.lines)
    family = "Fredoka" if friendly else "Rubik" if display else "DavidLibre"
    weight = 650 if display else 500
    return (f'<section class="layer text" dir="rtl" style="{mm_box(box.x, box.y, box.width, box.height)};'
            f'font-family:{family};font-weight:{weight};font-size:{box.size}pt;text-align:{align};color:{color};{extra}">'
            f'{content}</section>')


def text_at(value: str, name: str, x: float, y: float, width: float, height: float,
            maximum: int, minimum: int, max_lines: int, *, display: bool = False,
            color: str = INK, align: str = "center") -> tuple[str, TextBox]:
    points, lines, used = fit(value, maximum, minimum, width, height, max_lines,
                              DISPLAY if display else BODY, name)
    box = TextBox(x, y + (height - used) / 2, width, used, points, lines, name)
    return block(box, display=display, color=color, align=align), box



def linear_channel(value: float) -> float:
    return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4


LUMINANCE = tuple(linear_channel(value / 255) for value in range(256))
LUMINANCE_WEIGHTS = (0.2126, 0.7152, 0.0722)
RGB_LUMINANCE = tuple(tuple(weight * level for level in LUMINANCE) for weight in LUMINANCE_WEIGHTS)
MIN_STORY_CONTRAST = 4.5


def floating_style(image: Path, box: TextBox, geometry: Geometry) -> tuple[str, float]:
    # Decode the exact cropped JPEG that will sit under the text, including
    # brightness adjustment, spread splitting and any chosen crop anchor.
    w, h = geometry.media
    with Image.open(image) as final:
        x_scale, y_scale = final.width / w, final.height / h
        # Count a one-pixel rim for interpolated edges.
        sample = final.crop((
            max(0, floor(box.x * x_scale) - 1),
            max(0, floor(box.y * y_scale) - 1),
            min(final.width, ceil((box.x + box.width) * x_scale) + 1),
            min(final.height, ceil((box.y + box.height) * y_scale) + 1),
        )).convert("RGB")
    red, green, blue = RGB_LUMINANCE
    low, high = 1.0, 0.0
    for r, g, b in sample.get_flattened_data():
        light = red[r] + green[g] + blue[b]
        low, high = min(low, light), max(high, light)
    black, white = (low + 0.05) / 0.05, 1.05 / (high + 0.05)
    if max(black, white) >= MIN_STORY_CONTRAST:
        return ("#000000" if black >= white else "#ffffff"), 0.0

    # Simulate the sRGB alpha blend over a conservative lower bound for the
    # art's RGB channels. Use a little headroom for rasterization and conversion.
    darkest = tuple(lo / 255 for lo, _ in sample.getextrema())
    for step in range(1, 101):
        alpha = step / 100
        light = sum(weight * linear_channel(channel + alpha * (1 - channel))
                    for weight, channel in zip(LUMINANCE_WEIGHTS, darkest, strict=True))
        if (light + 0.05) / 0.05 >= 5.0:
            return "#000000", alpha
    raise AssertionError("A white wash must provide contrast against black")


def washed_art(image: Path, boundary_mm: float, media_height: float, from_top: bool, alpha: float) -> Path:
    # Rasterize the wash with the artwork, so flattening transparent PDF
    # gradients cannot leave a horizontal edge. Glyphs are still drawn later.
    with Image.open(image) as art:
        mask = Image.new("L", (1, art.height))
        row_mm = media_height / art.height
        distances = ((row * row_mm - boundary_mm) * (1 if from_top else -1) for row in range(art.height))
        mask.putdata([ceil(255 * alpha * min(1, max(0, 1 - distance / 20))) for distance in distances])
        white = Image.new("RGB", art.size, "#ffffff")
        washed = Image.composite(white, art, mask.resize(art.size))
        result = image.with_name(image.stem + "-washed.jpg")
        washed.save(result, quality=95, subsampling=0, optimize=True)
    return result


def wash_bounds(zone: str, w: float, h: float, y: float, panel_height: float) -> Rect:
    feather = 20.0
    if zone.startswith("top"):
        return 0, 0, w, min(h, y + panel_height + feather)
    wash_h = min(h, h - y + feather)
    return 0, h - wash_h, w, wash_h


def edge_wash(zone: str, w: float, h: float, y: float, panel_height: float,
              rgb: str, alpha: float) -> str:
    wash_x, wash_y, wash_w, wash_h = wash_bounds(zone, w, h, y, panel_height)
    feather = 20.0
    direction = "to bottom" if zone.startswith("top") else "to top"
    opaque = 100 * (wash_h - feather) / wash_h
    return (f'<div class="layer" style="{mm_box(wash_x, wash_y, wash_w, wash_h)};'
            f'background:linear-gradient({direction},rgba({rgb},{alpha}) 0%, '
            f'rgba({rgb},{alpha}) {opaque:.2f}%, rgba({rgb},0) 100%)"></div>')


def panel_layout(value: str, page: Page, geometry: Geometry, width_cap: float | None = None,
                 *, rubik: bool = False, height_mm: float | None = None,
                 friendly: bool = False) -> tuple[TextBox, Rect]:
    w, h = geometry.media
    inset = geometry.bleed + SAFE_MM + 2
    extra = max(geometry.gutter, BINDING_SAFE_MM - SAFE_MM)
    left = inset + (extra if page.side == "right" else 0)
    right = w - inset - (extra if page.side == "left" else 0)
    maximum = min(right - left, geometry.width * 0.80)
    if width_cap is not None:
        maximum = min(maximum, width_cap)
    padding_x, padding_y = 5.2, 3.1
    typeface = FRIENDLY if friendly else DISPLAY if rubik else BODY
    available_height = height_mm - 2 * padding_y if height_mm is not None else h * 0.31
    points, lines, used = fit(value, 27, 22, maximum - 2 * padding_x,
                              available_height, 4, typeface, f"Page {page.number} story text")
    text_w = (maximum - 2 * padding_x if height_mm is not None
              else max(text_width(line, points, typeface) for line in lines) + 1.4)
    pnl_w = text_w + 2 * padding_x
    pnl_h = height_mm if height_mm is not None else used + 2 * padding_y
    if page.zone.endswith("left"):
        x = left
    elif page.zone.endswith("right"):
        x = right - pnl_w
    else:
        x = (left + right - pnl_w) / 2
    y = geometry.bleed + 15 if page.zone.startswith("top") else h - geometry.bleed - 24 - pnl_h
    box = TextBox(x + padding_x, y + (pnl_h - used) / 2, text_w, used, points, lines, "story")
    return box, (x, y, pnl_w, pnl_h)


def panel(value: str, page: Page, geometry: Geometry, dark: bool,
          width_cap: float | None = None, *, rubik: bool = False, integrated: bool = False,
          floating_image: Path | None = None, caption_style: CaptionStyle | None = None,
          height_mm: float | None = None, friendly: bool = False) -> tuple[str, TextBox]:
    w, h = geometry.media
    box, (x, y, pnl_w, pnl_h) = panel_layout(value, page, geometry, width_cap, rubik=rubik,
                                                height_mm=height_mm, friendly=friendly)
    bg = "rgba(28,29,52,0.94)" if dark else "rgba(255,244,225,0.95)"
    colored = (f'<div class="layer" style="{mm_box(x, y, pnl_w, pnl_h)};'
               f'background:{bg};border-radius:4mm"></div>')
    color = CREAM if dark else INK
    if caption_style is not None:
        color = caption_style.text_color
        red, green, blue = bytes.fromhex(caption_style.backdrop_color[1:])
        alpha = caption_style.backdrop_opacity
        colored = solid(x, y, pnl_w, pnl_h, f"rgba({red},{green},{blue},{alpha})", 4) if alpha else ""
    elif floating_image is not None:
        color, wash = floating_style(floating_image, box, geometry)
        if wash:
            from_top = page.zone.startswith("top")
            boundary = y + pnl_h if from_top else y
            floating_image = washed_art(floating_image, boundary, h, from_top, wash)
        colored = picture(floating_image, 0, 0, w, h)
    elif integrated:
        colored = edge_wash(page.zone, w, h, y, pnl_h, "255,244,225", 0.97)
    return colored + block(box, color=color, align="right", display=rubik, friendly=friendly), box


class Art:
    """Cached profile-normalized source art and measured 300ppi renditions."""

    def __init__(self, folder: Path, brightness: float):
        self.folder = folder
        self.brightness = brightness
        self.native: dict[str, float] = {}
        self.staged: dict[str, float] = {}
        self.face_catalog = FACE_CATALOG
        # The composition uses sRGB; a separate PDF finalization step applies
        # the selected print color space to the actual encoded images.
        self.srgb = ImageCms.createProfile("sRGB")

    @lru_cache(maxsize=6)
    def source(self, path: Path) -> Image.Image:
        with Image.open(path) as raw:
            original = ImageOps.exif_transpose(raw)
            profile = original.info.get("icc_profile")
            if profile:
                source_profile = ImageCms.getOpenProfile(BytesIO(profile))
                original = ImageCms.profileToProfile(original, source_profile, self.srgb, outputMode="RGB")
            else:
                if original.mode == "CMYK":
                    raise ValueError(f"CMYK source requires an ICC profile: {path.name}")
                original = original.convert("RGB")
        return ImageEnhance.Brightness(original).enhance(self.brightness)

    @lru_cache(maxsize=80)
    def faces(self, path: Path) -> tuple[Rect, ...] | None:
        with path.open("rb") as source:
            digest = file_digest(source, "sha256").hexdigest()
        entry = self.face_catalog.get(digest)
        if not isinstance(entry, (list, tuple)) or any(not isinstance(box, (list, tuple)) for box in entry):
            return None
        regions = tuple(tuple(box) for box in entry)
        if any(len(box) != 4 or not all(type(v) in (int, float) and 0 <= v <= 1 for v in box)
               or not min(box[2:]) > 0 or box[0] + box[2] > 1.000001 or box[1] + box[3] > 1.000001
               for box in regions):
            return None
        return regions

    def crop_geometry(self, path: Path, width: float, height: float, name: str, *,
                      anchor: tuple[float, float] = (0.5, 0.5), crop: Rect | None = None) -> Crop:
        ratio = width / height
        raw_w, raw_h = self.source(path).size
        crop_w, crop_h = min(raw_w, raw_h * ratio), min(raw_h, raw_w / ratio)
        left, top = (raw_w - crop_w) * anchor[0], (raw_h - crop_h) * anchor[1]
        if crop:
            if not panoramic((raw_w, raw_h), width, height):
                raise ValueError(f"{name}: spread needs one panoramic asset near the trim-spread aspect ratio")
            x, y, sub_w, sub_h = crop
            left, top = left + x / width * crop_w, top + y / height * crop_h
            crop_w, crop_h = sub_w / width * crop_w, sub_h / height * crop_h
            width, height = sub_w, sub_h
        return Crop((left, top, crop_w, crop_h), (width, height))

    def record_resolution(self, original: Image.Image, placement: Crop, name: str,
                          native_pixels: tuple[int, int] | None) -> None:
        _, _, crop_w, crop_h = placement.source
        w, h = placement.size
        dpi = min(crop_w / w, crop_h / h) * 25.4
        self.staged[name] = dpi
        if native_pixels:
            raw_w, raw_h = original.size
            native_w, native_h = native_pixels
            if native_w > raw_w or native_h > raw_h:
                raise ValueError(f"{name}: original pixels exceed supplied art dimensions")
            if abs((native_w / native_h) / (raw_w / raw_h) - 1) > 0.04:
                raise ValueError(f"{name}: original and staged art dimensions disagree on aspect ratio")
            dpi *= min(native_w / raw_w, native_h / raw_h)
        self.native[name] = dpi

    def render(self, path: Path, placement: Crop, name: str,
               native_pixels: tuple[int, int] | None, shade_top: float = 0) -> Path:
        original = self.source(path)
        self.record_resolution(original, placement, name, native_pixels)
        left, top, crop_w, crop_h = placement.source
        target_w, target_h = map(px, placement.size)
        fitted = original.resize((target_w, target_h), Image.Resampling.LANCZOS,
                                 box=(left, top, left + crop_w, top + crop_h))
        if shade_top:
            # Composite the fade before PDF encoding, avoiding a hard clip
            # boundary when a PDF viewer flattens CMYK art with transparency.
            fade_rows = min(target_h, px(shade_top))
            mask = Image.new("L", (1, target_h))
            mask.putdata([round(145 * max(0, 1 - y / fade_rows)) for y in range(target_h)])
            tint = Image.new("RGB", fitted.size, (20, 23, 57))
            fitted = Image.composite(tint, fitted, mask.resize(fitted.size))
        out = self.folder / f"{name}.jpg"
        fitted.save(out, quality=95, subsampling=0, optimize=True)
        return out

    def crop(self, path: Path, width: float, height: float, name: str, *,
             anchor: tuple[float, float] = (0.5, 0.5), crop: Rect | None = None,
             native_pixels: tuple[int, int] | None = None, shade_top: float = 0) -> Path:
        placement = self.crop_geometry(path, width, height, name, anchor=anchor, crop=crop)
        return self.render(path, placement, name, native_pixels, shade_top)

    def contain(self, path: Path, viewport: Rect, name: str,
                native_pixels: tuple[int, int] | None = None) -> tuple[Path, Rect]:
        x, y, w, h = viewport
        raw_w, raw_h = self.source(path).size
        scale = min(w / raw_w, h / raw_h)
        image_w, image_h = raw_w * scale, raw_h * scale
        placement = Crop((0, 0, raw_w, raw_h), (image_w, image_h))
        image = self.render(path, placement, name, native_pixels)
        return image, (x + (w - image_w) / 2, y + (h - image_h) / 2, image_w, image_h)

    @lru_cache(maxsize=1)
    def story_paper(self, width: float, height: float) -> Path:
        target = self.folder / "story-paper.jpg"
        Image.new("RGB", (px(width), px(height)), PAPER).save(target, quality=95, optimize=True)
        return target

    def pattern(self, edition: Edition, *, barcode_reserve: bool = False, use_endpaper: bool = True) -> Path:
        if edition.endpaper_art and not barcode_reserve and use_endpaper:
            return self.crop(edition.endpaper_art, *edition.geometry.media, "endpaper-art")
        # A colored paper pattern uses hues and a motif variation derived from
        # the closing art, with a consistent ink limit suitable for a proof.
        image = self.source(edition.closing_art)
        reduced = image.resize((36, 36)).quantize(colors=6)
        color_index = max(reduced.getcolors(), default=(0, 0))[1]
        palette = reduced.getpalette() or [53, 50, 83]
        hue = palette[color_index * 3:color_index * 3 + 3]
        digest = sha256(image.tobytes()).digest()
        w, h = map(px, edition.geometry.media)
        background = tuple(int(249 * 0.86 + value * 0.14) for value in hue)
        tint = tuple(int(245 * 0.67 + value * 0.33) for value in hue)
        paper = Image.new("RGB", (w, h), background)
        draw = ImageDraw.Draw(paper)
        step = px(20 + digest[0] % 4)
        for row, y in enumerate(range(step // 2, h, step)):
            for col, x in enumerate(range(step // 2, w, step)):
                x += (row % 2) * step // 3
                radius = px(1.2 + digest[(row + col) % len(digest)] % 4 / 4)
                if (row + col + digest[1]) % 3:
                    draw.polygon([(x, y-radius), (x+radius//4, y-radius//4),
                                  (x+radius, y), (x+radius//4, y+radius//4),
                                  (x, y+radius), (x-radius//4, y+radius//4),
                                  (x-radius, y), (x-radius//4, y-radius//4)], fill=tint)
                else:
                    draw.ellipse((x-radius//3, y-radius//3, x+radius//3, y+radius//3), fill=tint)
        out = self.folder / ("inside-back-pattern.jpg" if barcode_reserve else "paper-pattern.jpg")
        paper.save(out, quality=94, subsampling=0)
        return out


def picture(path: Path, x: float, y: float, w: float, h: float, *, radius: int = 0) -> str:
    return (f'<img class="layer" style="{mm_box(x, y, w, h)};border-radius:{radius}mm" '
            f'alt="" src="{escape(path.resolve().as_uri(), quote=True)}"/>')


def solid(x: float, y: float, w: float, h: float, color: str, radius: int = 0) -> str:
    return (f'<div class="layer" style="{mm_box(x, y, w, h)};'
            f'background:{color};border-radius:{radius}mm"></div>')


def qr_image(url: str, folder: Path) -> Path:
    qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_Q, box_size=18, border=4)
    qr.add_data(url)
    qr.make(fit=True)
    path = folder / "qr.png"
    qr.make_image(fill_color="black", back_color="white").get_image().convert("L").save(path)
    return path


def document(parts: list[str], width: float, height: float, title: str) -> str:
    return f"""<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8">
<title>{escape(title)}</title><style>
@font-face {{font-family:DavidLibre;src:url("{BODY.as_uri()}");font-weight:500}}
@font-face {{font-family:Rubik;src:url("{DISPLAY.as_uri()}");font-weight:300 900}}
@font-face {{font-family:Fredoka;src:url("{FRIENDLY.as_uri()}");font-weight:500}}
@page {{size:{width}mm {height}mm;margin:0}}
html,body {{margin:0;padding:0}}
.sheet {{width:{width}mm;height:{height}mm;position:relative;overflow:hidden;break-after:page;direction:ltr}}
.sheet:last-child {{break-after:auto}}
.layer {{position:absolute;box-sizing:border-box}}
.text {{white-space:nowrap;line-height:1.31;font-weight:650}}
svg {{width:100%;height:100%}}
</style><body>{''.join(f'<main class="sheet">{part}</main>' for part in parts)}</body></html>"""


class ArtworkContrast:
    def __init__(self, image: Image.Image, size: tuple[float, float]):
        self.image = image
        self.scale = image.width / size[0], image.height / size[1]

    def sample(self, rect: Rect) -> Image.Image:
        x, y, w, h = rect
        sx, sy = self.scale
        return self.image.crop((max(0, floor(x * sx) - 1), max(0, floor(y * sy) - 1),
                                min(self.image.width, ceil((x + w) * sx) + 1),
                                min(self.image.height, ceil((y + h) * sy) + 1)))

    @staticmethod
    def luminance(channels) -> float:
        return sum(weight * linear_channel(value / 255)
                   for weight, value in zip(LUMINANCE_WEIGHTS, channels, strict=True))

    @staticmethod
    def ratio(foreground: str, low: float, high: float) -> float:
        color = ArtworkContrast.luminance(bytes.fromhex(foreground[1:]))
        # Channel-wise bounds are conservative even when extrema occur on different pixels.
        if color > high:
            return (color + 0.05) / (high + 0.05)
        if color < low:
            return (low + 0.05) / (color + 0.05)
        return 1

    def levels(self, rect: Rect) -> tuple[float, float]:
        red, green, blue = RGB_LUMINANCE
        low, high = 1.0, 0.0
        for r, g, b in self.sample(rect).get_flattened_data():
            value = red[r] + green[g] + blue[b]
            if value < low:
                low = value
            if value > high:
                high = value
        return low, high

    def limit(self, rect: Rect, foreground: str, backdrop: str = "#000000", alpha: float = 0) -> float:
        if not alpha:
            return self.ratio(foreground, *self.levels(rect))
        bounds = self.sample(rect).getextrema()
        shade = bytes.fromhex(backdrop[1:])
        low, high = (self.luminance(level * (1 - alpha) + ink * alpha
                                    for level, ink in zip(edge, shade, strict=True))
                     for edge in zip(*bounds, strict=True))
        return self.ratio(foreground, low, high)

    def natural(self, *rects: Rect) -> str | None:
        lows, highs = zip(*(self.levels(rect) for rect in rects), strict=True)
        colors = ("#000000", "#ffffff")
        color, ratio = max(((color, self.ratio(color, min(lows), max(highs))) for color in colors),
                           key=lambda each: each[1])
        return color if ratio >= MIN_STORY_CONTRAST else None


def rgba(color: str, opacity: float) -> str:
    r, g, b = bytes.fromhex(color[1:])
    return f"rgba({r},{g},{b},{opacity})"


def zone_order(requested: str) -> tuple[str, ...]:
    vertical, _, horizontal = requested.partition("-")
    opposite = "bottom" if vertical == "top" else "top"
    # Try the other edge at the same alignment before moving horizontally.
    preferred = (requested, opposite + (f"-{horizontal}" if horizontal else ""))
    return (*preferred, *(z for row in (vertical, opposite) for z in (row, row + "-right", row + "-left")
                           if z not in preferred))


def caption_layout(edition: Edition, page: Page, scene: Scene) -> tuple[TextBox, Rect]:
    index = 1 if scene.layout == "spread" and page.side == "left" else 0
    cap = scene.panel_widths[index] if scene.panel_widths else None
    height = scene.panel_heights[index] if scene.panel_heights else None
    return panel_layout(page.text, page, edition.geometry, cap, rubik=edition.story_font == "rubik",
                        height_mm=height, friendly=edition.story_font == "fredoka")


def story_text(box: TextBox, edition: Edition, color: str) -> str:
    return block(box, color=color, align="right", display=edition.story_font == "rubik",
                 friendly=edition.story_font == "fredoka")


def ink_rows(box: TextBox, story_font: str) -> tuple[Rect, ...]:
    typeface = {"rubik": DISPLAY, "fredoka": FRIENDLY}.get(story_font, BODY)
    row_height = box.height / len(box.lines)
    right = box.x + box.width
    # Text is right aligned. Include breathing room on both sides and above/below
    # each line for combining marks, browser layout and sampling uncertainty.
    rows = []
    for index, line in enumerate(box.lines):
        measured = text_width(line, box.size, typeface)
        rows.append((right - measured - 1.4, box.y + index * row_height - .7, measured + 2.1, row_height + 1.4))
    return tuple(rows)


def caption_overlay(contrast: ArtworkContrast, page: Page, scene: Scene, box: TextBox,
                    panel_rect: Rect, faces: tuple[Rect, ...], edition: Edition) -> tuple[str, str, Rect] | None:
    geometry = edition.geometry
    if scene.panel == "floating":
        footprint = padded(box.rect, 0.7)
        color = contrast.natural(*ink_rows(box, edition.story_font)) if safe(footprint, faces) else None
        return ("", color, footprint) if color else None

    style = scene.caption_style
    if scene.panel == "integrated":
        footprint = wash_bounds(page.zone, *geometry.media, panel_rect[1], panel_rect[3])
    else:
        footprint = padded(box.rect, 0.7) if style and style.backdrop_opacity == 0 else panel_rect
    if not safe(footprint, faces):
        return None
    if scene.panel == "bubble":
        # Keep the paper beneath visibly translucent even on the lightest art.
        for alpha in (.26, .36, .46, .56, .66, .72):
            shade = "#121427"
            if contrast.limit(box.rect, "#ffffff", shade, alpha) >= 5:
                return solid(*panel_rect, rgba(shade, alpha), 8), "#ffffff", footprint
        return None
    if style is None:
        style = (CaptionStyle(CREAM, "#1c1d34", .94) if scene.panel == "dark" else
                 CaptionStyle(INK, CREAM, .97 if scene.panel == "integrated" else .95))
    if contrast.limit(box.rect, style.text_color, style.backdrop_color, style.backdrop_opacity) < MIN_STORY_CONTRAST:
        return None
    if scene.panel == "integrated":
        backdrop = edge_wash(page.zone, *geometry.media, panel_rect[1], panel_rect[3], "255,244,225", .97)
    elif style.backdrop_opacity:
        backdrop = solid(*panel_rect, rgba(style.backdrop_color, style.backdrop_opacity), 4)
    else:
        backdrop = ""
    return backdrop, style.text_color, footprint


def folio_at(page: Page, x: float, y: float) -> TextBox:
    return text_at(str(page.folio), "folio", x + 1, y + 1, 10, 7, 13, 12, 1, display=True)[1]


def folio_overlay(contrast: ArtworkContrast, page: Page, geometry: Geometry, faces: tuple[Rect, ...],
                  caption: Rect) -> tuple[str, TextBox, Rect] | None:
    w, h = geometry.media
    inset = geometry.bleed + SAFE_MM + 2
    margin = geometry.bleed + max(BINDING_SAFE_MM, SAFE_MM + geometry.gutter) + 2
    # The outside edge is opposite the spine on each RTL leaf.
    outer, inner = (w - inset - 12, margin) if page.side == "right" else (inset, w - margin - 12)
    for y in (h - geometry.bleed - 21, geometry.bleed + SAFE_MM + 2):
        for x in (w / 2 - 6, outer, inner):
            box = folio_at(page, x, y)
            footprint = (x, y, 12, 9)
            if not safe(footprint, faces) or intersect(footprint, caption):
                continue
            color = contrast.natural(box.rect)
            if color:
                return block(box, color=color, display=True), box, footprint
            if contrast.limit(box.rect, "#ffffff", "#121427", .72) >= 5:
                backdrop = solid(*footprint, rgba("#121427", .72), 4)
                return backdrop + block(box, color="#ffffff", display=True), box, footprint
    return None


def caption_evidence(mode: str, page: Page, zone: str, art: Rect, caption: Rect,
                     folio: Rect, faces: tuple[Rect, ...] | None) -> dict:
    def rounded(box: Rect) -> list[float]:
        return [round(value, 3) for value in box]

    return {"mode": mode, "requestedZone": page.zone, "zone": zone,
            "artBoxMm": rounded(art), "captionBoxMm": rounded(caption), "folioBoxMm": rounded(folio),
            "facePaddingMm": FACE_PADDING_MM,
            "faceBoxesMm": [rounded(face) for face in faces] if faces is not None else None}


def overlay_story(edition: Edition, page: Page, scene: Scene, image: Path,
                  faces: tuple[Rect, ...]) -> tuple[str, list[TextBox], dict] | None:
    size = edition.geometry.media
    with Image.open(image) as encoded:
        contrast = ArtworkContrast(encoded, size)
        for zone in zone_order(page.zone):
            candidate = replace(page, zone=zone)
            box, panel_rect = caption_layout(edition, candidate, scene)
            overlay = caption_overlay(contrast, candidate, scene, box, panel_rect, faces, edition)
            if overlay is None:
                continue
            backdrop, color, footprint = overlay
            folio = folio_overlay(contrast, page, edition.geometry, faces, footprint)
            if folio is None:
                continue
            folio_html, folio_box, folio_rect = folio
            artwork = (0, 0, *size)
            content = picture(image, *artwork) + backdrop + story_text(box, edition, color) + folio_html
            return content, [box, folio_box], caption_evidence("overlay", page, zone, artwork,
                                                              footprint, folio_rect, faces)
    return None


def story_art_name(page: Page) -> str:
    return f"story-{page.number:02d}"


def strip_story(edition: Edition, pages: list[Page], scene: Scene, art: Art,
                faces: tuple[Rect, ...] | None) -> list[tuple[str, list[TextBox], dict]]:
    geometry = edition.geometry
    w, h = geometry.media
    source_w = 2 * geometry.width + 2 * geometry.bleed if scene.layout == "spread" else w
    captions = [caption_layout(edition, replace(page, zone="bottom"), scene) for page in pages]
    separator = min(rect[1] for _, rect in captions) - 7
    art_inset = geometry.bleed + 4
    viewport = (art_inset, art_inset, source_w - 2 * art_inset, separator - art_inset - 4)
    name = story_art_name(pages[0])
    image, frame = art.contain(scene.art, viewport, name, scene.native_pixels)
    paper = picture(art.story_paper(w, h), 0, 0, w, h)
    paper_contrast = ArtworkContrast(Image.new("RGB", (1, 1), CREAM), geometry.media)
    output = []
    for page, (caption, panel_rect) in zip(pages, captions, strict=True):
        art.native[story_art_name(page)] = art.native[name]
        art.staged[story_art_name(page)] = art.staged[name]
        offset = geometry.width if scene.layout == "spread" and page.side == "right" else 0
        x, y, image_w, image_h = frame
        placed = x - offset, y, image_w, image_h
        visible = intersect(placed, (0, 0, w, h))
        assert visible is not None
        projected = (tuple(hit for a, b, c, d in faces
                           if (hit := intersect((placed[0] + a * image_w, y + b * image_h, c * image_w, d * image_h),
                                                (0, 0, w, h)))) if faces is not None else None)
        strip = (0, separator, w, h - separator)
        folio_rect = w / 2 - 6, h - geometry.bleed - 21, 12, 9
        folio = folio_at(page, *folio_rect[:2])
        content = paper + picture(image, *placed) + solid(*strip, CREAM)
        backdrop, color = "", INK
        if scene.panel in ("bubble", "dark", "manual"):
            style = caption_overlay(paper_contrast, page, scene, caption, panel_rect, (), edition)
            if style:
                backdrop, color, _ = style
        content += backdrop + story_text(caption, edition, color) + block(folio, display=True)
        output.append((content, [caption, folio], caption_evidence("strip", page, "bottom", visible,
                                                                 strip, folio_rect, projected)))
    return output


def compose_story(edition: Edition, pages: list[Page], scene: Scene, art: Art) -> list[tuple[str, list[TextBox], dict]]:
    geometry = edition.geometry
    w, h = geometry.media
    spread = scene.layout == "spread"
    canvas_w = 2 * geometry.width + 2 * geometry.bleed if spread else w
    pixels = art.source(scene.art).size
    if spread and not panoramic(pixels, canvas_w, h):
        raise ValueError(f"{story_art_name(pages[0])}: spread needs one panoramic asset near the trim-spread aspect ratio")
    faces = art.faces(scene.art)
    overlays = []
    if faces is not None:
        whole = art.crop_geometry(scene.art, canvas_w, h, story_art_name(pages[0]), anchor=scene.anchor)
        trim = geometry.bleed, geometry.bleed, canvas_w - 2 * geometry.bleed, h - 2 * geometry.bleed
        # Protect even faces outside the crop. A face already cut off at the source edge can
        # still be kept intact by containing the source in the non-overlay layout.
        if all(includes(trim, face) for face in whole.project(faces, pixels)):
            for page in pages:
                name = story_art_name(page)
                offset = geometry.width if page.side == "right" else 0
                leaf = (offset, 0, w, h) if spread else None
                crop = art.crop_geometry(scene.art, canvas_w, h, name, anchor=scene.anchor, crop=leaf)
                local_faces = tuple(face for face in crop.project(faces, pixels)
                                    if intersect(padded(face, FACE_PADDING_MM), (0, 0, w, h)))
                image = art.render(scene.art, crop, name, scene.native_pixels)
                overlay = overlay_story(edition, page, scene, image, local_faces)
                if overlay is None:
                    break
                overlays.append(overlay)
            if len(overlays) == len(pages):
                return overlays
    # Both leaves fall back together so the panel strip is aligned and the panoramic art meets.
    return strip_story(edition, pages, scene, art, faces)


def compose_interior(edition: Edition, pages: list[Page], art: Art) -> tuple[list[str], list[dict]]:
    geometry = edition.geometry
    width, height = geometry.media
    scale_x, scale_y = geometry.width / 220, geometry.height / 220
    center = width / 2
    pattern = art.pattern(edition, use_endpaper=False)
    endpaper = art.pattern(edition) if edition.endpaper_art else pattern
    evidence, parts = [], []
    story_pages: dict[int, list[Page]] = {}
    for page in pages:
        if page.scene is not None:
            story_pages.setdefault(page.scene, []).append(page)
    stories = {page.number: composition for index, group in story_pages.items()
               for page, composition in zip(group, compose_story(edition, group, edition.scenes[index], art), strict=True)}
    for page in pages:
        boxes: list[TextBox] = []
        kind = page.kind
        content = ""
        asset_name = None
        placement = None

        def text(value: str, name: str, x: float, y: float, w: float, h: float,
                 maximum: int, minimum: int, max_lines: int, **style) -> None:
            nonlocal content
            html, box = text_at(value, name, x, y, w, h, maximum, minimum, max_lines, **style)
            content += html
            boxes.append(box)

        if kind == "story":
            asset_name = story_art_name(page)
            content, boxes, placement = stories[page.number]
        elif kind in ("opening-art", "dedication-art"):
            source = edition.cover_art
            native = edition.cover_native_pixels
            if kind == "dedication-art":
                alternate = edition.dedication_art or edition.endpaper_art
                if alternate is not None:
                    source, native = alternate, None
            asset_name = kind
            image = art.crop(source, width, height, asset_name, native_pixels=native)
            content += picture(image, 0, 0, width, height)
        else:
            content += picture(endpaper if kind == "endpaper" else pattern, 0, 0, width, height)
            if kind in ("title", "title-credits", "dedication", "closing"):
                card_w, card_h = 178 * scale_x, 178 * scale_y
                content += solid(center - card_w / 2, (height - card_h)/2, card_w, card_h, PAPER, 7)
            if kind == "title":
                text(edition.title, "title", 27 * scale_x, 32 * scale_y, width - 54 * scale_x,
                     41 * scale_y, 41, 29, 2)
                text(edition.creator, "creator", 35 * scale_x, 75 * scale_y,
                     width - 70 * scale_x, 14 * scale_y, 17, 14, 2, display=True)
                vignette_w, vignette_h = 92 * scale_x, 80 * scale_y
                asset_name = "title-vignette"
                image, frame = art.contain(edition.cover_art,
                                           (center - vignette_w / 2, 99 * scale_y, vignette_w, vignette_h),
                                           asset_name, edition.cover_native_pixels)
                content += picture(image, *frame)
            elif kind == "title-credits":
                # Use the binding clearance on both sides of the centred title.
                # This also keeps long credits clear of the fold at smaller trims.
                margin = max(geometry.bleed + max(BINDING_SAFE_MM, SAFE_MM + geometry.gutter) + 2,
                             25 * scale_x)
                column = width - 2 * margin
                text(edition.title, "title", margin, 26 * scale_y, column,
                     55 * scale_y, 39, 16, 5)
                text(edition.creator, "creator", margin, 83 * scale_y, column,
                     25 * scale_y, 18, 12, 3, display=True)
                mark = 15 * scale_y
                logo_y = (117 if edition.copyright else 145) * scale_y
                content += f'<div class="layer" style="{mm_box(center - mark / 2, logo_y, mark, mark)}">{LOGO}</div>'
                if edition.copyright:
                    text(edition.copyright, "copyright", margin, 137 * scale_y,
                         column, 57 * scale_y, 16, 12, 7, display=True)
            elif kind == "dedication":
                text(edition.dedication, "dedication", 32 * scale_x, 53 * scale_y,
                     width - 64 * scale_x, 49 * scale_y, 26, 20, 4)
                vignette_w, vignette_h = 86 * scale_x, 70 * scale_y
                asset_name = "dedication-vignette"
                image, frame = art.contain(edition.dedication_art or edition.cover_art,
                                           (center - vignette_w / 2, 118 * scale_y, vignette_w, vignette_h),
                                           asset_name, edition.cover_native_pixels if not edition.dedication_art else None)
                content += picture(image, *frame)
            elif kind == "copyright":
                content += f'<div class="layer" style="{mm_box(center - 9, 71 * scale_y, 18, 18)}">{LOGO}</div>'
                if edition.copyright:
                    text(edition.copyright, "copyright", 32 * scale_x, 95 * scale_y,
                         width - 64 * scale_x, 36 * scale_y, 15, 13, 4, display=True)
                else:
                    text(edition.creator, "copyright-credit", 32 * scale_x, 95 * scale_y,
                         width - 64 * scale_x, 36 * scale_y, 15, 13, 2, display=True)
            elif kind == "closing":
                vignette_w, vignette_h = 148 * scale_x, 132 * scale_y
                asset_name = "closing-wink"
                image, frame = art.contain(edition.closing_art,
                                           (center - vignette_w / 2, 38 * scale_y, vignette_w, vignette_h),
                                           asset_name, edition.closing_native_pixels)
                content += picture(image, *frame)
                text("סוף", "closing", 37 * scale_x, 177 * scale_y,
                     width - 74 * scale_x, 18 * scale_y, 28, 23, 1, display=True)
        parts.append(content)
        evidence.append({"page": page.number, "side": page.side, "kind": kind,
                         "scene": page.scene + 1 if page.scene is not None else None, "folio": page.folio,
                         "boxes": [box.evidence() for box in boxes],
                         **({"captionPlacement": placement} if placement is not None else {}),
                         "nativeDpi": round(art.native[asset_name], 2) if asset_name else None,
                         "stagedDpi": round(art.staged[asset_name], 2) if asset_name else None})
    return parts, evidence


def compose_cover(edition: Edition, spine: float, art: Art) -> tuple[list[str], list[dict]]:
    geometry = edition.geometry
    width, height = geometry.cover_media(spine)
    page_width, _ = geometry.media
    scale_x, scale_y = geometry.width / 220, geometry.height / 220
    front_end = geometry.bleed + geometry.width
    back_start = front_end + spine
    sizes = []
    cover = solid(0, 0, width, height, NIGHT)

    def text(value: str, name: str, x: float, y: float, w: float, h: float,
             maximum: int, minimum: int, max_lines: int, **style) -> None:
        nonlocal cover
        html, box = text_at(value, name, x, y, w, h, maximum, minimum, max_lines, **style)
        cover += html
        sizes.append(box.evidence())

    # Outside RTL wrap is Front | Spine | Back, viewed flat.
    title_x = geometry.bleed + SAFE_MM + 3
    title_width = front_end - title_x - max(BINDING_SAFE_MM, SAFE_MM + geometry.gutter) - 3
    title_html, title_box = text_at(edition.title, "cover-title", title_x, geometry.bleed + SAFE_MM,
                                     title_width, 31 * scale_y, 42, 32, 2, color=CREAM)
    creator_html, creator_box = text_at(edition.creator, "cover-creator", title_x,
                                         title_box.y + title_box.height + 1.8, title_width,
                                         9 * scale_y, 17, 14, 1, display=True, color=GOLD)
    logo_plate = 13, height - 31, 17, 17
    source = edition.cover_art
    native = edition.cover_native_pixels
    known = art.faces(source)
    full = (0, 0, front_end, height)
    fade = 62 * scale_y
    hero = None
    if known is not None:
        crop = art.crop_geometry(source, front_end, height, "cover-front")
        faces = crop.project(known, art.source(source).size)
        trim = geometry.bleed, geometry.bleed, geometry.width, geometry.height
        exclusions = ((0, 0, front_end, fade), logo_plate, title_box.rect, creator_box.rect)
        if all(includes(trim, face) for face in faces) and all(safe(rect, faces) for rect in exclusions):
            image = art.render(source, crop, "cover-front", native, shade_top=fade)
            with Image.open(image) as encoded:
                contrast = ArtworkContrast(encoded, (front_end, height))
                if (contrast.limit(title_box.rect, CREAM) >= MIN_STORY_CONTRAST
                        and contrast.limit(creator_box.rect, GOLD) >= MIN_STORY_CONTRAST):
                    hero = picture(image, *full)
    if hero is None:
        spacing = geometry.bleed + 4
        start = creator_box.y + creator_box.height + 7
        viewport = spacing, start, front_end - 2 * spacing, logo_plate[1] - start - 4
        image, frame = art.contain(source, viewport, "cover-front", native)
        hero = picture(image, *frame)
    cover += hero + title_html + creator_html
    sizes.extend((title_box.evidence(), creator_box.evidence()))
    cover += solid(*logo_plate, NIGHT, 2)
    cover += f'<div class="layer" style="{mm_box(15, height - 29, 13, 13)}">{DARK_LOGO}</div>'

    back_x = back_start + 19 * scale_x
    back_w = geometry.width - 38 * scale_x
    # A single ink field carries the blurb, the creator note and the imprint.
    text(edition.blurb, "back-blurb", back_x, 22 * scale_y, back_w, 71 * scale_y,
         23, 18, 7, color=CREAM)
    if edition.about_author:
        text("על היוצרים", "back-author-heading", back_x, 94 * scale_y, back_w,
             10 * scale_y, 16, 14, 1, color=GOLD, display=True)
        text(edition.about_author, "back-about-author", back_x, 107 * scale_y, back_w, 33 * scale_y,
             17, 14, 4, color=CREAM)

    rule_y = 155 * scale_y
    cover += solid(back_x, rule_y, back_w, .35, GOLD)
    logo_x = back_x
    logo_y = 178 * scale_y
    cover += f'<div class="layer" style="{mm_box(logo_x, logo_y, 14, 14)}">{DARK_LOGO}</div>'
    text("סיפוראי", "back-logo-text", logo_x + 14, logo_y, 29 * scale_x, 14,
         15, 12, 1, display=True, color=GOLD)

    if edition.qr_url:
        qr_size = 38 * scale_x
        qr_x = back_x + back_w - qr_size
        row_y = 162 * scale_y
        cover += picture(qr_image(edition.qr_url, art.folder), qr_x, row_y, qr_size, qr_size)
        label_w = 42 * scale_x
        label_h = 11 * scale_y
        text("לספר שלכם", "qr-label", qr_x - label_w - 4, row_y + (qr_size - label_h) / 2,
             label_w, label_h, 14, 12, 1, display=True, color=CREAM)
    parts = [cover]

    if edition.inside_cover:
        # BookPod specifies a 40 × 15 mm barcode in the middle of the
        # left side of the optional inside cover; its example shows it near
        # the bottom. The 5 mm trim offset is inferred, not specified.
        inside_back = art.pattern(edition, barcode_reserve=True)
        inside_front = art.pattern(edition)
        inside = picture(inside_back, 0, 0, page_width, height)
        inside += solid(geometry.bleed + (geometry.width - 40) / 2,
                        geometry.bleed + geometry.height - 5 - 15, 40, 15, "#fff")
        inside += picture(inside_front, back_start - geometry.bleed, 0, page_width, height)
        parts.append(inside)
    return parts, sizes
