"""Extract a user-confirmed title from a reference frame, independently of photo slots."""

import base64
import os
import subprocess
from pathlib import Path

import cv2 as cv
import numpy as np

from media import jpg, proc
from effects import label


# Data travels through stdin. The command is constant and only uses local Windows APIs.
_OCR = r"""
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder,Windows.Foundation,ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Foundation,ContentType=WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1
function Get-WinRTResult($operation, [type]$type) {
    $task = $asTask.MakeGenericMethod($type).Invoke($null, @($operation))
    $task.GetAwaiter().GetResult()
}
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if (!$engine) {
    $lang = [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages | Select-Object -First 1
    $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
}
$stream = [Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
$writer = [Windows.Storage.Streams.DataWriter]::new($stream)
$writer.WriteBytes([Convert]::FromBase64String([Console]::In.ReadToEnd()))
$null = Get-WinRTResult $writer.StoreAsync() ([uint32])
$null = $writer.DetachStream()
$stream.Seek(0)
$decoder = Get-WinRTResult ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
$bitmap = Get-WinRTResult $decoder.GetSoftwareBitmapAsync() ([Windows.Graphics.Imaging.SoftwareBitmap])
$result = Get-WinRTResult $engine.RecognizeAsync($bitmap) ([Windows.Media.Ocr.OcrResult])
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::Write(($result.Lines | ForEach-Object { $_.Text }) -join [Environment]::NewLine)
"""


def decode_mask(alpha):
    data = base64.b64decode(alpha, validate=True)
    mask = cv.imdecode(np.frombuffer(data, np.uint8), cv.IMREAD_GRAYSCALE)
    if mask is None:
        raise ValueError("Invalid title mask")
    return mask


def recognize(alpha):
    mask = decode_mask(alpha)
    scale = min(3, 2200 / max(mask.shape))
    image = cv.resize(255 - mask, None, fx=scale, fy=scale, interpolation=cv.INTER_CUBIC)
    image = cv.copyMakeBorder(image, 25, 25, 25, 25, cv.BORDER_CONSTANT, value=255)
    executable = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
    with proc(
        [executable, "-NoProfile", "-NonInteractive", "-Command", _OCR],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    ) as child:
        try:
            output, error = child.communicate(base64.b64encode(cv.imencode(".png", image)[1]), timeout=20)
        except subprocess.TimeoutExpired:
            child.kill()
            raise ValueError("Windows OCR timeout")
        if child.returncode:
            raise ValueError("Windows OCR unavailable")
    return output.decode("utf-8-sig").strip().replace("\r\n", "\n")[:300]


def suggest(frame):
    """Find a group of bright letter-sized components. Never apply guesses automatically."""
    h, w = frame.shape[:2]
    unit = min(h, w)
    bright = (frame.min(axis=2) >= 220).astype(np.uint8)
    _, _, stats, _ = cv.connectedComponentsWithStats(bright)
    letters = np.zeros_like(bright)
    for x, y, a, b, area in stats[1:]:
        if (
            unit * 0.017 <= b <= unit * 0.16
            and a <= unit * 0.18
            and 0.10 < area / (a * b) < 0.94
            and 0.09 * h < y < 0.90 * h
        ):
            letters[y : y + b, x : x + a] = 1
    pad = max(3, round(unit * 0.026))
    groups = cv.dilate(letters, np.ones((2 * pad + 1, 2 * pad + 1), np.uint8))
    _, _, boxes, _ = cv.connectedComponentsWithStats(groups)
    best = 0
    region = None
    for x, y, a, b, _ in boxes[1:]:
        if a < unit * 0.14 or a < b or b > h * 0.45:
            continue
        score = int(letters[y : y + b, x : x + a].sum())
        if score > best:
            best = score
            region = [
                max(0, (x + pad // 2) / w),
                max(0, (y + pad // 2) / h),
                min(1, (x + a + 3 * pad) / w),
                min(1, (y + b + pad) / h),
            ]
    return region


def sample(ref, time):
    if not Path(ref["path"]).is_file():
        raise ValueError("Không tìm thấy video mẫu / Reference file unavailable")
    cap = cv.VideoCapture(ref["path"])
    try:
        last = max(0, ref["duration"] - 1 / max(1, ref["fps"]))
        cap.set(cv.CAP_PROP_POS_MSEC, max(0, min(time, last)) * 1000)
        ok, frame = cap.read()
        if not ok:
            raise ValueError("Không đọc được khung hình mẫu / Cannot read reference frame")
    finally:
        cap.release()
    scale = min(1, 1920 / max(frame.shape[:2]))
    if scale < 1:
        frame = cv.resize(frame, None, fx=scale, fy=scale, interpolation=cv.INTER_AREA)
    return dict(image=base64.b64encode(jpg(frame, 97)).decode(), region=suggest(frame))


def prepare(layer, w, h):
    x, y, r, b = np.round(np.clip(layer["region"], 0, 1) * [w, h, w, h]).astype(int)
    if r <= x or b <= y:
        raise ValueError("Empty title region")
    if layer.get("text"):
        glyph = label(layer["text"][:300], 64, layer.get("font", "serif"), "#ffffff")
        scale = min((r - x) / glyph.width, (b - y) / glyph.height)
        gw, gh = max(1, round(glyph.width * scale)), max(1, round(glyph.height * scale))
        mask = cv.resize(np.asarray(glyph.getchannel("A")), (gw, gh), interpolation=cv.INTER_AREA)
        x, y = x + (r - x - gw) // 2, y + (b - y - gh) // 2
        r, b = x + gw, y + gh
    else:
        mask = cv.resize(decode_mask(layer["alpha"]), (r - x, b - y), interpolation=cv.INTER_LINEAR)
    color = np.array(list(bytes.fromhex(layer["color"][1:]))[::-1], dtype=np.float32)
    return (slice(y, b), slice(x, r)), mask[:, :, None].astype(np.float32) / 255, color


def draw(frame, prepared):
    box, alpha, color = prepared
    roi = frame[box]
    roi[:] = roi * (1 - alpha) + color * alpha
