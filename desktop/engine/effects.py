"""Bounded effect registry. All instructions are data; no dynamic code evaluation."""

import math
from functools import lru_cache

import cv2 as cv
import numpy as np
import shaders
from PIL import Image, ImageDraw, ImageFont

REGISTRY = {}


def effect(*ids):
    def add(fn):
        for name in ids:
            REGISTRY[name] = fn
        return fn

    return add


def clamp(v, lo=0.0, hi=1.0):
    return max(lo, min(hi, float(v)))


def mix(a, b, w):
    return cv.addWeighted(a, 1 - w, b, w, 0)


def blend(a, b, w, mode="normal"):
    if mode == "screen":
        b = 255 - cv.multiply(255 - a, 255 - b, scale=1 / 255)
    elif mode == "multiply":
        b = cv.multiply(a, b, scale=1 / 255)
    elif mode == "add":
        b = cv.add(a, b)
    elif mode == "lighten":
        b = cv.max(a, b)
    return mix(a, b, clamp(w))


def curve(f, t):
    if t < f["start"] or t > f["end"]:
        return 0
    u = clamp((t - f["start"]) / max(0.00001, f["end"] - f["start"]))
    keys = sorted(f.get("keys") or [[0, 1], [1, 1]])
    left = keys[0]
    right = keys[-1]
    for a, b in zip(keys, keys[1:]):
        if u <= b[0]:
            left = a
            right = b
            break
    x = clamp((u - left[0]) / max(0.000001, right[0] - left[0]))
    ease = f.get("ease")
    if ease == "smooth":
        x = x * x * (3 - 2 * x)
    elif ease == "in":
        x = x * x
    elif ease == "out":
        x = 1 - (1 - x) ** 2
    return clamp((left[1] + (right[1] - left[1]) * x) * f.get("strength", 0.5))


def warp(a, scale=1, angle=0, x=0, y=0):
    h, w = a.shape[:2]
    m = cv.getRotationMatrix2D((w / 2, h / 2), angle, scale)
    m[:, 2] += [w * x, h * y]
    return cv.warpAffine(a, m, (w, h), borderMode=cv.BORDER_REFLECT_101)


def blur(a, r):
    if cv.ocl.useOpenCL():
        return cv.GaussianBlur(cv.UMat(a), (0, 0), r).get()
    return cv.GaussianBlur(a, (0, 0), r)


@effect("flash", "black", "white")
def light(a, k, s, t, d, state):
    return mix(a, np.full_like(a, 0 if k == "black" else 255), s)


@effect("zoom", "zoomOut", "shake", "vibration", "pan", "spin")
def move(a, k, s, t, d, state):
    if k == "pan":
        return warp(a, 1 + 0.25 * s, 0, 0.11 * s * math.cos(d), 0.11 * s * math.sin(d))
    if k == "spin":
        return warp(a, 1.08, s * math.degrees(d or 0.23))
    if k in ("shake", "vibration"):
        speed = 87 if k == "vibration" else 31
        return warp(
            a,
            1 + 0.1 * s,
            math.sin(t * 17) * s * 1.5,
            0.038 * s * math.sin(t * speed + d),
            0.035 * s * math.cos(t * speed * 1.32),
        )
    return warp(a, 1 + s * (0.65 if k == "zoom" else -0.33))


@effect("zoomBlur", "radialBlur", "directional", "motionBlur", "gaussian")
def soften(a, k, s, t, d, state):
    if k == "gaussian":
        return blur(a, 1 + s * min(a.shape[:2]) * 0.014)
    if k in ("directional", "motionBlur"):
        n = int(2 + s * min(a.shape[:2]) * 0.034) | 1
        kernel = np.zeros((n, n), np.float32)
        x = int((n // 2) * math.cos(d))
        y = int((n // 2) * math.sin(d))
        cv.line(kernel, (n // 2 - x, n // 2 - y), (n // 2 + x, n // 2 + y), 1, 1)
        result = cv.filter2D(a, -1, kernel / max(kernel.sum(), 1))
        return mix(result, state.get("prev", a), 0.24 * s) if k == "motionBlur" else result
    b = a
    for j in range(1, 6):
        b = mix(
            b,
            warp(a, 1 + s * j * 0.04 if k == "zoomBlur" else 1, s * j * 1.2 if k == "radialBlur" else 0),
            1 / (j + 1),
        )
    return b


@effect("rgb", "chromatic", "glitch", "vhs")
def analog(a, k, s, t, d, state):
    h, w = a.shape[:2]
    b = a.copy()
    shift = max(1, int(w * s * 0.03))
    if k == "chromatic":
        b[:, :, 2] = warp(a[:, :, 2], 1 + 0.045 * s)
        b[:, :, 0] = warp(a[:, :, 0], 1 - 0.035 * s)
    else:
        for c, sign in ((0, 1), (2, -1)):
            b[:, :, c] = np.roll(
                a[:, :, c],
                (round(math.sin(d) * shift * sign), round(math.cos(d) * shift * sign)),
                axis=(0, 1),
            )
    if k == "glitch":
        rng = np.random.default_rng(int(t * 15))
        for i in range(6):
            y = int(rng.integers(0, h))
            e = y + int(h * 0.04)
            b[y:e] = np.roll(b[y:e], int(rng.normal() * shift * 5), axis=1)
    if k == "vhs":
        b[::3] = cv.convertScaleAbs(b[::3], alpha=1 - 0.45 * s)
        b = cv.GaussianBlur(b, (5, 1), 1.4)
    return b


@effect("grain", "burn", "leak", "bloom", "glow", "dream")
def film(a, k, s, t, d, state):
    h, w = a.shape[:2]
    if k == "grain":
        noise = np.random.default_rng(int(t * 30)).normal(0, 28 * s, (h, w)).astype(np.int16)
        return cv.add(a, cv.merge([noise] * 3), dtype=cv.CV_8U)
    if k in ("burn", "leak"):
        m = np.zeros_like(a)
        c = (int((0.5 + 0.5 * math.sin(t + d)) * w), int(h * (0.5 + 0.5 * math.cos(t * 0.81))))
        cv.circle(m, c, int(w * (0.45 if k == "burn" else 0.25)), (30, 123, 255), -1)
        return blend(
            a, cv.resize(blur(cv.resize(m, (128, 128)), 17), (w, h)), s, "add" if k == "burn" else "screen"
        )
    sm = cv.resize(a, (max(8, w // 4), max(8, h // 4)))
    if k == "bloom":
        sm = cv.convertScaleAbs(cv.subtract(sm, (150, 150, 150, 0)), alpha=2.2)
    b = cv.resize(blur(sm, 4), (w, h))
    return blend(a, b, s * 0.78, "normal" if k == "dream" else "screen")


@effect("ghost", "echo", "double")
def trail(a, k, s, t, d, state):
    b = state.get("prev", a)
    if k == "double":
        b = warp(b, 1.08, 0, 0.06 * math.cos(d), 0.04 * math.sin(d))
    return blend(a, b, s * 0.75, "screen" if k == "ghost" else "normal")


@effect("mirror", "kaleidoscope", "fisheye", "lens", "distortion", "parallax", "zoom3d")
def lens(a, k, s, t, d, state):
    h, w = a.shape[:2]
    if k == "mirror":
        return mix(a, cv.flip(a, 1 if math.cos(d) >= 0 else 0), s)
    # Remap in normalized coordinates; intensity is a depth proxy, not metric depth.
    y, x = np.mgrid[-1 : 1 : complex(h), -1 : 1 : complex(w)].astype(np.float32)
    if k == "kaleidoscope":
        r, angle = cv.cartToPolar(x, y)
        angle = np.abs((angle + d) % (math.pi / 3) - math.pi / 6)
        xx, yy = cv.polarToCart(r, angle)
        x = x * (1 - s) + xx * s
        y = y * (1 - s) + yy * s
    elif k == "distortion":
        x += np.sin(y * 12 + t * 4 + d) * s * 0.08
    elif k in ("parallax", "zoom3d"):
        depth = (
            cv.resize(blur(cv.resize(cv.cvtColor(a, cv.COLOR_BGR2GRAY), (96, 96)), 4), (w, h)).astype(
                np.float32
            )
            / 255
        )
        if k == "parallax":
            x += s * 0.12 * (depth - 0.45) * math.sin(t * 2 + d)
        else:
            z = 1 + s * 0.38 * (depth + 0.3)
            x /= z
            y /= z
    else:
        fac = 1 + s * (x * x + y * y) * (0.24 if k == "fisheye" else -0.16)
        x *= fac
        y *= fac
    return cv.remap(
        a, (x + 1) * ((w - 1) / 2), (y + 1) * ((h - 1) / 2), cv.INTER_LINEAR, borderMode=cv.BORDER_REFLECT
    )


@effect("particles", "sparkle", "bokeh")
def particles(a, k, s, t, d, state):
    h, w = a.shape[:2]
    m = np.zeros_like(a)
    rng = np.random.default_rng(713)
    for i in range(round(80 * s)):
        px, py, delay, speed = rng.random(4)
        v = t * (speed + 0.2) * 0.14
        x = int(((px + v * math.sin(d)) % 1) * w)
        y = int(((py - v * math.cos(d)) % 1) * h)
        r = max(1, int((0.5 + 0.5 * math.sin(t * 4 + delay * 7)) * w * (0.052 if k == "bokeh" else 0.009)))
        if k == "sparkle":
            cv.drawMarker(m, (x, y), (220, 239, 255), cv.MARKER_CROSS, 2 * r, 2, cv.LINE_AA)
        else:
            cv.circle(m, (x, y), r, (205, 227, 255), -1, cv.LINE_AA)
    return blend(a, blur(m, 5) if k == "bokeh" else m, 0.44 if k == "bokeh" else 0.85, "screen")


@effect("mono", "warm", "cool", "contrast")
def grade(a, k, s, t, d, state):
    if k == "mono":
        return mix(a, cv.cvtColor(cv.cvtColor(a, cv.COLOR_BGR2GRAY), cv.COLOR_GRAY2BGR), s)
    if k == "contrast":
        return cv.addWeighted(a, 1 + s * 0.8, a, 0, -90 * s)
    return cv.add(a, (-38 * s, 5 * s, 35 * s, 0) if k == "warm" else (35 * s, 4 * s, -27 * s, 0))


def apply(a, fx, t, state):
    for f in sorted(fx, key=lambda k: k.get("layer", 0)):
        k = f["id"]
        s = curve(f, t)
        if s <= 0 or k == "none":
            continue
        direction = math.radians(f.get("direction", 0))
        b = shaders.run(a, k, s, t, direction)
        if b is None:
            b = REGISTRY[k](a, k, s, t, direction, state)
        a = b if f.get("blend", "normal") == "normal" else blend(a, b, s, f["blend"])
    if any(f["id"] in ("ghost", "double", "echo", "motionBlur") for f in fx):
        state["prev"] = a.copy()
    return a


@lru_cache(maxsize=24)
def label(text, size, font, color):
    face = ImageFont.truetype(
        "C:/Windows/Fonts/"
        + {"serif": "georgiab.ttf", "sans": "segoeuib.ttf", "mono": "consolab.ttf"}[font],
        size,
    )
    dummy = ImageDraw.Draw(Image.new("L", (1, 1)))
    x, y, r, b = dummy.multiline_textbbox((0, 0), text, font=face, align="center", stroke_width=2)
    if (r - x) * (b - y) > 15000000:
        raise ValueError("Caption too large")
    image = Image.new("RGBA", (math.ceil(r - x + 8), math.ceil(b - y + 8)))
    ImageDraw.Draw(image).multiline_text(
        (4 - x, 4 - y), text, font=face, fill=color, stroke_width=2, stroke_fill="#181818", align="center"
    )
    return image


def typography(frame, c, t):
    if not c.get("text") or t < c.get("textStart", 0) or t > c.get("textEnd", c["duration"]):
        return frame
    h, w = frame.shape[:2]
    im = Image.fromarray(cv.cvtColor(frame, cv.COLOR_BGR2RGB))
    glyph = label(
        c["text"][:300],
        int(max(12, min(h, w) * clamp(c.get("size", 0.07), 0.015, 0.25))),
        c.get("font", "sans"),
        c.get("ink", "#ffffff"),
    )
    factor = min(1, w * 0.96 / glyph.width, h * 0.96 / glyph.height)
    if factor < 1:
        glyph = glyph.resize((max(1, round(glyph.width * factor)), max(1, round(glyph.height * factor))))
    y = c.get("ty", 0.75)
    p = clamp((t - c.get("textStart", 0)) / 0.35)
    if c.get("animated"):
        y += 0.15 * (1 - p) ** 2
    im.paste(glyph, (round(w * c.get("tx", 0.5) - glyph.width / 2), round(h * y - glyph.height / 2)), glyph)
    result = cv.cvtColor(np.array(im), cv.COLOR_RGB2BGR)
    return mix(frame, result, p) if c.get("animated") else result
