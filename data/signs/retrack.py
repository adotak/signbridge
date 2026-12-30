"""Tracks the signers' hands again, more thoroughly, and adds their faces.

    python data/signs/retrack.py <videos-dir> <image-landmarks-dir> <out-dir> \\
        --hand hand_landmarker.task --face face_mesh_solution_packed_assets.data [--part 0/2]

The dataset's own landmarks miss a raised hand in roughly a third of the frames. This follows hands
from frame to frame and, where that fails, looks again at a magnified crop around the wrist.

The face model is the one inside the npm package `@mediapipe/face_mesh`.

Writes `<clip>.track.bin`: little-endian float32, 256 per frame:
  2 hands (left, right) x 21 x 3   image coordinates 0..1, NaN when not seen
  2 hands x 21 x 3                 metres
  4                                face: brow, mouthOpen, smile, pucker (see `expression`)
Needs mediapipe, ai-edge-litert, opencv-python and numpy.
"""

from __future__ import annotations

import argparse
import warnings
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np
from ai_edge_litert.interpreter import Interpreter
from mediapipe.tasks.python import BaseOptions, vision

W, H = 640, 480
FACE_MODEL_BYTES = slice(2495952, 3737848)  # the 468-point model inside the packed file


def expression(face: np.ndarray, resting: np.ndarray) -> np.ndarray:
    """468 face points per frame -> brow, mouthOpen, smile, pucker relative to the resting face."""

    def dist(a, b):
        return np.linalg.norm(face[:, a] - face[:, b], axis=-1)

    eyes = dist(33, 263)
    up = face[:, 10] - face[:, 152]
    up /= np.linalg.norm(up, axis=-1, keepdims=True)

    def rise(p, q):
        return ((p - q) * up).sum(-1) / eyes

    left, right = (face[:, 33] + face[:, 133]) / 2, (face[:, 263] + face[:, 362]) / 2
    pairs = ((105, left), (66, left), (334, right), (296, right))
    brow = np.mean([rise(face[:, p], e) for p, e in pairs], axis=0)
    mouth = dist(13, 14) / eyes
    corner = np.mean([rise(face[:, a], face[:, b]) for a in (61, 291) for b in (13, 14)], axis=0)
    width = dist(61, 291) / eyes
    raw = np.stack([brow, mouth, corner, width], axis=1)

    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        still = np.nanmedian(raw[resting] if resting.sum() >= 5 else raw, axis=0)
    move = np.nan_to_num(raw - still)
    smile = move[:, 2] / 0.03 + np.clip(move[:, 3], 0, None) / 0.12
    out = [move[:, 0] / 0.045, move[:, 1] / 0.25, smile, -move[:, 3] / 0.09]
    out = np.stack(out, axis=1)
    out = np.sign(out) * np.clip(np.abs(out) - 0.08, 0, None)  # tracking jitter
    return np.clip(out, [-1, 0, -1, 0], 1).astype(np.float32)


def resting_frames(pose: np.ndarray) -> np.ndarray:
    """Both wrists hang low: the signer has not started or is done."""
    shoulders = (pose[:, 11, 1] + pose[:, 12, 1]) / 2
    width = np.maximum(np.abs(pose[:, 11, 0] - pose[:, 12, 0]), 0.05)
    return (np.minimum(pose[:, 15, 1], pose[:, 16, 1]) - shoulders) / width > 1.3


class Tracker:
    def __init__(self, hand_model: str, face_model: str) -> None:
        self.hand_model = hand_model
        self.crop = self.hands(vision.RunningMode.IMAGE, 1, 0.15)
        self.net = Interpreter(model_content=Path(face_model).read_bytes()[FACE_MODEL_BYTES])
        self.net.allocate_tensors()
        self.net_in = self.net.get_input_details()[0]["index"]
        outs = self.net.get_output_details()
        self.net_points = next(o["index"] for o in outs if o["shape"][-1] == 1404)
        self.net_score = next(o["index"] for o in outs if o["shape"][-1] == 1)

    def hands(self, mode, count: int, confidence: float):
        return vision.HandLandmarker.create_from_options(
            vision.HandLandmarkerOptions(
                base_options=BaseOptions(model_asset_path=self.hand_model),
                running_mode=mode,
                num_hands=count,
                min_hand_detection_confidence=confidence,
                min_hand_presence_confidence=confidence,
                min_tracking_confidence=confidence,
            )
        )

    def face(self, rgb, cx: float, cy: float, size: float):
        size = max(size, 40)
        k = 192 / size
        crop = cv2.warpAffine(
            rgb, np.array([[k, 0, 96 - cx * k], [0, k, 96 - cy * k]], np.float32), (192, 192)
        )
        self.net.set_tensor(self.net_in, (crop[None] / 255.0).astype(np.float32))
        self.net.invoke()
        pts = self.net.get_tensor(self.net_points).reshape(468, 3) * np.float32(size / 192)
        pts[:, 0] += cx - size / 2
        pts[:, 1] += cy - size / 2
        return pts, float(self.net.get_tensor(self.net_score).ravel()[0])

    def run(self, video: Path, pose: np.ndarray):
        n = len(pose)
        image = np.full((n, 2, 21, 3), np.nan, np.float32)
        world = image.copy()
        faces = np.full((n, 468, 3), np.nan, np.float32)
        found = np.zeros((n, 2), bool)
        px = np.array([W, H])

        def arr(points):
            return np.array([[p.x, p.y, p.z] for p in points], np.float32)

        def picture(rgb):
            return mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb))

        follow = self.hands(vision.RunningMode.VIDEO, 2, 0.3)
        cap = cv2.VideoCapture(str(video))
        box = None
        for i in range(n):
            ok, frame = cap.read()
            if not ok:
                break
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            p = pose[i]
            wrists = [p[15, :2] * px, p[16, :2] * px]

            # 1. Follow both hands through the video; give each to the nearer wrist.
            r = follow.detect_for_video(picture(rgb), i * 40)
            seen = [
                (arr(a), arr(w))
                for a, w in zip(r.hand_landmarks, r.hand_world_landmarks, strict=True)
            ]
            d = [[np.linalg.norm(h[0][0, :2] * px - w) for w in wrists] for h in seen]
            owner = {}
            if len(seen) == 2:
                straight = d[0][0] + d[1][1] <= d[0][1] + d[1][0]
                owner = {0: 0, 1: 1} if straight else {1: 0, 0: 1}
            elif len(seen) == 1:
                owner = {int(d[0][0] >= d[0][1]): 0}
            for side, j in owner.items():
                if d[j][side] < 110:
                    image[i, side], world[i, side] = seen[j]
                    found[i, side] = True

            # 2. Look again, magnified, where a raised hand should be.
            shoulder_width = max(abs(p[11, 0] - p[12, 0]) * W, 60)
            shoulder_y = (p[11, 1] + p[12, 1]) / 2 * H
            for side in (0, 1):
                if found[i, side]:
                    continue
                q = p[[15, 17, 19] if side == 0 else [16, 18, 20], :2].mean(0) * px
                if q[1] > H - 12 or (q[1] - shoulder_y) / shoulder_width > 1.5:
                    continue
                z = 130
                x0, y0 = int(q[0] - z), int(q[1] - z)
                pad = cv2.copyMakeBorder(rgb, z, z, z, z, cv2.BORDER_REPLICATE)
                crop = pad[y0 + z : y0 + 3 * z, x0 + z : x0 + 3 * z]
                if crop.shape[0] < 2 * z or crop.shape[1] < 2 * z:
                    continue
                big = cv2.resize(crop, (4 * z, 4 * z), interpolation=cv2.INTER_CUBIC)
                r = self.crop.detect(picture(big))
                if not r.hand_landmarks:
                    continue
                a = arr(r.hand_landmarks[0])
                a[:, 0] = (a[:, 0] * 2 * z + x0) / W
                a[:, 1] = (a[:, 1] * 2 * z + y0) / H
                a[:, 2] *= 2 * z / W
                if np.linalg.norm(a[0, :2] * px - wrists[side]) > 70:
                    continue
                other = image[i, 1 - side]
                if found[i, 1 - side] and np.linalg.norm((a[9, :2] - other[9, :2]) * px) < 28:
                    continue  # the same hand twice
                image[i, side], world[i, side] = a, arr(r.hand_world_landmarks[0])
                found[i, side] = True

            if box is None:
                c = p[[7, 8], :2].mean(0) * px
                box = (c[0], c[1] + 8, max(90, np.linalg.norm((p[7, :2] - p[8, :2]) * px) * 2.1))
            pts, score = self.face(rgb, *box)
            box = None
            if score > 0.4:
                faces[i] = pts
                low, high = pts[:, :2].min(0), pts[:, :2].max(0)
                box = (*(low + high) / 2, float((high - low).max() * 1.5))
        follow.close()
        return image, world, faces


def pack(image, world, faces, pose) -> bytes:
    n = len(image)
    face = expression(faces, resting_frames(pose))
    rows = [image.reshape(n, -1), world.reshape(n, -1), face]
    return np.concatenate(rows, axis=1).astype("<f4").tobytes()


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("videos", type=Path)
    ap.add_argument("landmarks", type=Path)
    ap.add_argument("out", type=Path)
    ap.add_argument("--hand", required=True)
    ap.add_argument("--face", required=True)
    ap.add_argument("--part", default="0/1", help="run several at once: 0/4, 1/4, ...")
    args = ap.parse_args()
    part, parts = map(int, args.part.split("/"))
    args.out.mkdir(parents=True, exist_ok=True)
    tracker = Tracker(args.hand, args.face)
    for video in sorted(args.videos.glob("*.mp4"))[part::parts]:
        target = args.out / f"{video.stem}.track.bin"
        source = args.landmarks / f"{video.stem}.landmarks-mediapipe-image.csv"
        if target.exists() or not source.exists():
            continue
        table = np.loadtxt(source, delimiter=",", skiprows=1, ndmin=2)
        pose = table.reshape(len(table), 75, 5)[:, :33]
        target.write_bytes(pack(*tracker.run(video, pose), pose))


if __name__ == "__main__":
    main()
