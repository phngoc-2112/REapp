"""Find stationary photo openings exposed by the empty tail of a template."""

import cv2 as cv
import numpy as np


def outlined_subject(frame):
    """Recover a white-outlined cutout cropped by the bottom and a side of the canvas."""
    h, w = frame.shape[:2]
    white = ((np.min(frame, axis=2) > 235) & (np.ptp(frame, axis=2) < 24)).astype(np.uint8)
    size = max(3, round(w * 0.009) | 1)
    white = cv.morphologyEx(white, cv.MORPH_CLOSE, np.ones((size, size), np.uint8))
    _, labels, stats, _ = cv.connectedComponentsWithStats(white)
    for label in np.argsort(-stats[:, cv.CC_STAT_AREA]):
        x, y, width, height, area = stats[label]
        if not label or width < w * 0.25 or height < h * 0.1 or area > width * height * 0.22:
            continue
        if x > size and x + width < w - size:
            continue
        left = x <= size
        upper = np.uint8(labels == label)
        if not left:
            upper, white = cv.flip(upper, 1), cv.flip(white, 1)
        # Close the contour where the outline runs off the edge of the source photo.
        bottom = np.flatnonzero(white[-size:].any(axis=0))
        bottom = bottom[np.abs(bottom - width) < w * 0.12]
        if not len(bottom):
            return None
        aligned = labels if left else cv.flip(labels, 1)
        ends = aligned[-size:, bottom]
        lower_id = np.bincount(ends[ends > 0]).argmax()
        lower = np.uint8(aligned == lower_id)
        if lower.mean() > 0.1 or lower_id == label:
            return None
        ys, xs = np.nonzero(upper)
        start = int(ys[np.argmin(xs)])
        upper[start:, 0] = 1
        upper[start, : int(xs.min()) + 1] = 1
        for row in range(y + height - 1, h):
            edge = np.flatnonzero(lower[row])
            upper[row, : int(edge[-1]) + 1 if len(edge) else int(xs.max()) + 1] = 1
        contour = max(
            cv.findContours(upper, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE)[0], key=cv.contourArea
        )
        cv.drawContours(upper, [contour], 0, 1, cv.FILLED)
        if 0.045 < upper.mean() < 0.5:
            return upper if left else cv.flip(upper, 1)
    return None


def openings(first, empty, slots):
    h, w = first.shape[:2]
    gray = cv.cvtColor(empty, cv.COLOR_BGR2GRAY)
    if (gray < 20).mean() < 0.55:
        return None
    size = max(3, round(w * 0.006) | 1)
    mask = cv.morphologyEx(np.uint8(gray > 65), cv.MORPH_CLOSE, np.ones((size, size), np.uint8))
    contours, hierarchy = cv.findContours(mask, cv.RETR_CCOMP, cv.CHAIN_APPROX_SIMPLE)
    windows = []
    for i, contour in enumerate(contours):
        if hierarchy[0, i, 3] < 0 or cv.contourArea(contour) < w * h * 0.025:
            continue
        quad = cv.approxPolyDP(contour, 0.025 * cv.arcLength(contour, True), True)
        if len(quad) != 4 or not cv.isContourConvex(quad):
            continue
        region = np.zeros_like(mask)
        cv.drawContours(region, [contour], 0, 1, cv.FILLED)
        if gray[region > 0].mean() < 15 and first[region > 0].std() > 15:
            windows.append(region)
    if len(windows) < 2 or len(windows) not in (slots, slots - 1):
        return None
    windows.sort(key=lambda a: np.nonzero(a)[0].mean())
    if len(windows) < slots:
        subject = outlined_subject(first)
        if subject is None:
            return None
        inner = cv.erode(subject, np.ones((size * 2 + 1, size * 2 + 1), np.uint8))
        # Preserve the white rim, but avoid an uncovered seam where the rim stops.
        rim = cv.dilate(np.uint8(first.min(axis=2) > 225), np.ones((size, size), np.uint8))
        inner[rim == 0] = subject[rim == 0]
        for window in windows:
            window[subject > 0] = 0
        windows.append(inner)
    polys = []
    for region in windows:
        contours = cv.findContours(region, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE)[0]
        if not contours or max(map(cv.contourArea, contours)) < w * h * 0.015:
            return None
        shape = cv.approxPolyDP(max(contours, key=cv.contourArea), max(1, w / 440), True)
        polys.append((shape.reshape(-1, 2) / [w - 1, h - 1]).round(6).tolist())
    return polys


def detect(ref):
    slots = ref.get("slots", 0)
    scenes = ref.get("scenes", [])
    if not 2 <= slots <= 12 or len(scenes) != 2:
        return None
    if scenes[1]["duration"] > min(1, ref["duration"] * 0.1) or scenes[0]["motion"] > 0.015:
        return None
    cap = cv.VideoCapture(ref["path"])
    try:
        ok, first = cap.read()
        if not ok:
            return None
        cap.set(cv.CAP_PROP_POS_MSEC, scenes[1]["start"] * 1000)
        ok, empty = cap.read()
        if not ok:
            return None
        scale = min(1, 1280 / max(first.shape[:2]))
        if scale < 1:
            first, empty = [
                cv.resize(f, None, fx=scale, fy=scale, interpolation=cv.INTER_AREA)
                for f in (first, empty)
            ]
        polys = openings(first, empty, slots)
        if polys:
            return dict(polys=polys, end=scenes[1]["start"])
    finally:
        cap.release()
    return None
