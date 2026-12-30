"""Builds the realistic signers (`apps/web` avatar) from MakeHuman's CC0 data.

    python data/avatar/build_human.py <makehuman-repo> <assets-dir> <out-dir>

* <makehuman-repo>  https://github.com/makehumancommunity/makehuman (mesh, rig, face shapes)
* <assets-dir>      `assets/` of the npm package `ara3d-data` (skins, hair, clothes; CC0)

Needs numpy and opencv-python. Every person is fitted to one shared skeleton, so a
recorded sign puts the hands in the same place whoever performs it.
"""

from __future__ import annotations

import gzip
import itertools
import json
import struct
import sys
from pathlib import Path

import cv2
import numpy as np

FINGERS = ["Thumb", "Index", "Middle", "Ring", "Little"]
SEGMENTS = {
    f: (
        ["Metacarpal", "Proximal", "Distal"]
        if f == "Thumb"
        else ["Proximal", "Intermediate", "Distal"]
    )
    for f in FINGERS
}
SIDES = {"left": ("L", 1.0), "right": ("R", -1.0)}

PEOPLE = {
    "bilal": {
        "macro": "male",
        "ethnicity": {"caucasian": 0.6, "asian": 0.2, "african": 0.2},
        "shape": {"chin/chin-width-incr": 0.2, "nose/nose-scale-vert-incr": 0.1},
        "skin": "skin_young_caucasian_male.jpg",
        "hair": "short01",
        "brows": "eyebrow001",
        "lashes": "eyelashes01",
        "shirt": "male_casualsuit02",
        "shirt_color": (0.10, 0.22, 0.30),
        "hair_color": (0.42, 0.36, 0.34),
        "eyes": "eyes_darkbrown.png",
    },
    "ayesha": {
        "macro": "female",
        "ethnicity": {"caucasian": 0.6, "asian": 0.25, "african": 0.15},
        "shape": {"breast/female-young-averagemuscle-averageweight-mincup-averagefirmness": 0.8},
        "skin": "skin_young_caucasian_female.jpg",
        "hair": "long01",
        "brows": "eyebrow010",
        "lashes": "eyelashes02",
        "shirt": "male_casualsuit02",
        "shirt_color": (0.30, 0.10, 0.20),
        "hair_color": (0.36, 0.30, 0.29),
        "eyes": "eyes_darkbrown.png",
    },
}

# Face shapes the app drives -> MakeHuman expression units.
FACE = {
    "browUp": {"eyebrows-left-up": 0.9, "eyebrows-right-up": 0.9},
    "browInnerUp": {"eyebrows-left-inner-up": 1.0, "eyebrows-right-inner-up": 1.0},
    "browDown": {"eyebrows-left-down": 1.0, "eyebrows-right-down": 1.0},
    "blink": {"eye-left-closure": 1.0, "eye-right-closure": 1.0},
    "eyeWide": {"eye-left-opened-up": 1.0, "eye-right-opened-up": 1.0},
    "mouthOpen": {"mouth-open": 1.0},
    "mouthPart": {"mouth-parling": 1.0},
    "smile": {"mouth-corner-puller": 1.0},
    "frown": {"mouth-depression": 1.0},
    "pucker": {"mouth-pursing": 1.0},
    "noseWrinkle": {"nose-left-elevation": 1.0, "nose-right-elevation": 1.0},
}


# --------------------------------------------------------------------------- reading


def read_obj(path: Path):
    verts, uvs, faces, group = [], [], [], ""
    for line in path.open(encoding="utf-8"):
        p = line.split()
        if not p:
            continue
        if p[0] == "v":
            verts.append([float(x) for x in p[1:4]])
        elif p[0] == "vt":
            uvs.append([float(x) for x in p[1:3]])
        elif p[0] == "g":
            group = p[1]
        elif p[0] == "f":
            c = [q.split("/") for q in p[1:]]
            faces.append((group, [int(q[0]) - 1 for q in c], [int(q[1]) - 1 for q in c]))
    return np.array(verts), np.array(uvs), faces


def read_target(path: Path, n: int) -> np.ndarray:
    d = np.zeros((n, 3))
    for line in path.open(encoding="utf-8"):
        if line.startswith("#") or not line.strip():
            continue
        i, x, y, z = line.split()
        d[int(i)] = [float(x), float(y), float(z)]
    return d


def read_pack(path: Path):
    b = gzip.decompress(path.read_bytes())
    size = struct.unpack("<I", b[4:8])[0]
    head = json.loads(b[8 : 8 + size])
    base = 8 + size
    base += (-base) % 4
    types = {
        "Uint32Array": np.uint32,
        "Float32Array": np.float32,
        "Uint8Array": np.uint8,
        "Uint16Array": np.uint16,
        "Int32Array": np.int32,
        "Int16Array": np.int16,
    }
    arrays = {
        a["name"]: np.frombuffer(b, types[a["type"]], a["length"], base + a["offset"])
        for a in head["arrays"]
    }
    return head["meta"], arrays


class Garment:
    """Hair, clothes, brows...: a mesh tied to points of the body, so it follows any body shape."""

    def __init__(self, path: Path) -> None:
        self.meta, a = read_pack(path)
        self.refs = a["refs"].reshape(-1, 3)
        self.w = a["weights"].reshape(-1, 3)
        self.off = a["offsets"].reshape(-1, 3)
        sizes = a["faceSizes"]
        names = [k for k in a if k not in ("refs", "weights", "offsets", "faceSizes")]
        self.extra = {k: a[k] for k in names}
        starts = np.concatenate([[0], np.cumsum(sizes.astype(int))]).astype(int)
        fv, ft = a["faceVerts"], a["faceUVs"]
        self.faces = [
            ("", fv[s:e].tolist(), ft[s:e].tolist()) for s, e in itertools.pairwise(starts)
        ]
        self.uvs = a["uvs"].reshape(-1, 2)

    def fit(self, body: np.ndarray) -> np.ndarray:
        scale = [abs(body[a][i] - body[b][i]) / d for i, (a, b, d) in enumerate(self.meta["scale"])]
        return (body[self.refs] * self.w[..., None]).sum(1) + self.off * np.array(scale)

    def follow(self, delta: np.ndarray) -> np.ndarray:
        return (delta[self.refs] * self.w[..., None]).sum(1)


# --------------------------------------------------------------------------- skeleton


def unit(v):
    return v / np.linalg.norm(v)


def between(a, b):
    """Shortest rotation taking direction a to b."""
    a, b = unit(a), unit(b)
    v, c = np.cross(a, b), float(a @ b)
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


def axis_rotation(axis, deg):
    a = np.radians(deg)
    k = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
    return np.eye(3) + np.sin(a) * k + (1 - np.cos(a)) * k @ k


def hand_basis(u, to_index):
    x = unit(u)
    w = unit(np.cross(x, to_index))
    return np.stack([x, np.cross(w, x), w], axis=1)


def bone_frames(joint):
    """Position and rotation of every avatar bone in MakeHuman's own standing pose.

    Rotations follow the conventions of packages/avatar (arms along X, palms down, thumbs forward),
    so the mesh deforms from the pose it was modelled in instead of from a T-pose.
    """
    j = joint
    pos = {
        "hips": j("spine05"),
        "spine": j("spine04"),
        "chest": j("spine02"),
        "upperChest": j("spine01"),
        "neck": j("neck01"),
        "head": j("head"),
    }
    rot = {k: np.eye(3) for k in pos}
    parent = {
        "hips": None,
        "spine": "hips",
        "chest": "spine",
        "upperChest": "chest",
        "neck": "upperChest",
        "head": "neck",
    }
    ey, ez = np.array([0, 1.0, 0]), np.array([0, 0, 1.0])
    for side, (s, d) in SIDES.items():
        eye = f"{side}Eye"
        pos[eye], rot[eye], parent[eye] = j(f"eye.{s}"), np.eye(3), "head"
        sh, el, wr = j(f"upperarm01.{s}"), j(f"lowerarm01.{s}"), j(f"wrist.{s}")
        u, f = unit(el - sh), unit(wr - el)
        # Elbows bend forward: the arm's local Y is the elbow's axis.
        bend = np.cross(u, f)
        if np.linalg.norm(bend) < 0.02 or bend @ np.cross(u, ez) < 0:
            bend = np.cross(u, ez)
        y = unit(bend) * -d
        upper = np.stack([d * u, y, np.cross(d * u, y)], axis=1)
        lower = np.stack([d * f, y, np.cross(d * f, y)], axis=1)
        knuckles = [j(f"finger{k}-1.{s}") for k in (2, 3, 4, 5)]
        rest = hand_basis(np.array([d, 0, 0]), ez)
        hand = hand_basis(np.mean(knuckles, 0) - wr, knuckles[0] - knuckles[3]) @ rest.T
        names = [f"{side}Shoulder", f"{side}UpperArm", f"{side}LowerArm", f"{side}Hand"]
        for name, p, r, par in zip(
            names,
            [j(f"clavicle.{s}"), sh, el, wr],
            [np.eye(3), upper, lower, hand],
            ["upperChest", *names[:3]],
            strict=True,
        ):
            pos[name], rot[name], parent[name] = p, r, par
        twist = f"{side}LowerArmTwist"
        pos[twist], rot[twist], parent[twist] = (el + wr) / 2, lower, f"{side}LowerArm"
        for k, finger in enumerate(FINGERS, start=1):
            pts = [j(f"finger{k}-{i}.{s}") for i in (1, 2, 3)] + [j(f"finger{k}-3.{s}", "tail")]
            r, par = hand, f"{side}Hand"
            for i, seg in enumerate(SEGMENTS[finger]):
                local = r.T @ unit(pts[i + 1] - pts[i])
                if finger == "Thumb":
                    r = r @ between(np.array([d, 0, 0]), local)
                elif i == 0:
                    bend_deg = np.degrees(np.arctan2(-local[1], d * local[0]))
                    spread = np.degrees(np.arcsin(np.clip(local[2], -1, 1)))
                    r = r @ axis_rotation(ey, -d * spread) @ axis_rotation(ez, -d * bend_deg)
                else:
                    bend_deg = np.degrees(np.arctan2(-local[1], d * local[0]))
                    r = r @ axis_rotation(ez, -d * bend_deg)
                name = f"{side}{finger}{seg}"
                pos[name], rot[name], parent[name] = pts[i], r, par
                par = name
    return pos, rot, parent


def bone_for(mh: str) -> str:
    base, _, s = mh.partition(".")
    side = "left" if s == "L" else "right"
    if base.startswith("finger"):
        k, i = int(base[6]), int(base[8])
        return f"{side}{FINGERS[k - 1]}{SEGMENTS[FINGERS[k - 1]][i - 1]}"
    fixed = {
        "wrist": "Hand",
        "lowerarm01": "LowerArm",
        "lowerarm02": "LowerArmTwist",
        "upperarm01": "UpperArm",
        "upperarm02": "UpperArm",
        "shoulder01": "Shoulder",
        "clavicle": "Shoulder",
        "eye": "Eye",
    }
    if base in fixed:
        return side + fixed[base]
    if base.startswith("metacarpal"):
        return f"{side}Hand"
    trunk = {
        "spine05": "hips",
        "spine04": "spine",
        "spine03": "spine",
        "spine02": "chest",
        "breast": "chest",
        "spine01": "upperChest",
        "neck01": "neck",
        "neck02": "neck",
        "root": "hips",
        "pelvis": "hips",
    }
    if base in trunk:
        return trunk[base]
    return "hips" if base.startswith(("upperleg", "lowerleg", "foot", "toe")) else "head"


# --------------------------------------------------------------------------- glTF


class Glb:
    def __init__(self) -> None:
        self.bin = bytearray()
        self.g: dict = {
            "asset": {
                "version": "2.0",
                "generator": "SignBridge build_human.py",
                "copyright": "CC0 1.0. Derived from MakeHuman.",
            },
            "scene": 0,
            "scenes": [{"nodes": []}],
            "nodes": [],
            "meshes": [],
            "skins": [],
            "accessors": [],
            "bufferViews": [],
            "materials": [],
            "textures": [],
            "images": [],
            "samplers": [{"magFilter": 9729, "minFilter": 9987}],
            "extensionsUsed": ["EXT_texture_webp"],
            "extensionsRequired": ["EXT_texture_webp"],
        }

    def view(self, data: bytes, target: int | None = None) -> int:
        self.bin += b"\0" * (-len(self.bin) % 4)
        v = {"buffer": 0, "byteOffset": len(self.bin), "byteLength": len(data)}
        if target:
            v["target"] = target
        self.bin += data
        self.g["bufferViews"].append(v)
        return len(self.g["bufferViews"]) - 1

    def accessor(self, a: np.ndarray, kind: str, *, target=None, bounds=False, norm=False) -> int:
        code = {"float32": 5126, "uint32": 5125, "uint16": 5123, "uint8": 5121}[a.dtype.name]
        acc = {
            "bufferView": self.view(a.tobytes(), target),
            "componentType": code,
            "count": len(a),
            "type": kind,
        }
        if bounds:
            acc["min"], acc["max"] = a.min(0).tolist(), a.max(0).tolist()
        if norm:
            acc["normalized"] = True
        self.g["accessors"].append(acc)
        return len(self.g["accessors"]) - 1

    def sparse(self, delta: np.ndarray) -> int:
        """Morph target: only the vertices that move are stored."""
        idx = np.where(np.abs(delta).max(1) > 2e-5)[0].astype(np.uint16)
        if len(idx) == 0:
            idx = np.array([0], np.uint16)
        val = delta[idx].astype(np.float32)
        self.g["accessors"].append(
            {
                "componentType": 5126,
                "count": len(delta),
                "type": "VEC3",
                "min": np.minimum(val.min(0), 0).tolist(),
                "max": np.maximum(val.max(0), 0).tolist(),
                "sparse": {
                    "count": len(idx),
                    "indices": {"bufferView": self.view(idx.tobytes()), "componentType": 5123},
                    "values": {"bufferView": self.view(val.tobytes())},
                },
            }
        )
        return len(self.g["accessors"]) - 1

    def texture(self, img: np.ndarray, quality: int) -> int:
        data = cv2.imencode(".webp", img, [cv2.IMWRITE_WEBP_QUALITY, quality])[1].tobytes()
        self.g["images"].append({"bufferView": self.view(data), "mimeType": "image/webp"})
        i = len(self.g["images"]) - 1
        self.g["textures"].append({"sampler": 0, "extensions": {"EXT_texture_webp": {"source": i}}})
        return len(self.g["textures"]) - 1

    def save(self, path: Path) -> None:
        self.g["buffers"] = [{"byteLength": len(self.bin)}]
        js = json.dumps(self.g, separators=(",", ":")).encode()
        js += b" " * (-len(js) % 4)
        self.bin += b"\0" * (-len(self.bin) % 4)
        total = 12 + 8 + len(js) + 8 + len(self.bin)
        path.write_bytes(
            struct.pack("<4sII", b"glTF", 2, total)
            + struct.pack("<I4s", len(js), b"JSON")
            + js
            + struct.pack("<I4s", len(self.bin), b"BIN\0")
            + bytes(self.bin)
        )


# --------------------------------------------------------------------------- building


class Builder:
    def __init__(self, mh: Path, assets: Path) -> None:
        self.data = mh / "makehuman" / "data"
        self.assets = assets
        self.verts, self.uvs, self.faces = read_obj(self.data / "3dobjs" / "base.obj")
        self.rig = json.loads((self.data / "rigs" / "default.mhskel").read_text("utf-8"))
        weights = json.loads((self.data / "rigs" / "default_weights.mhw").read_text("utf-8"))
        self.weights = weights["weights"]
        self.n = len(self.verts)

    def target(self, name: str) -> np.ndarray:
        return read_target(self.data / "targets" / f"{name}.target", self.n)

    def joints(self, body: np.ndarray):
        def joint(bone: str, end: str = "head") -> np.ndarray:
            idx = self.rig["joints"][self.rig["bones"][bone][end]]
            return body[idx].mean(0)

        return joint

    def shape(self, p: dict) -> np.ndarray:
        g = p["macro"]
        body = self.verts + self.target(
            f"macrodetails/universal-{g}-young-averagemuscle-averageweight"
        )
        for eth, k in p["ethnicity"].items():
            body = body + k * self.target(f"macrodetails/{eth}-{g}-young")
        for name, k in p["shape"].items():
            body = body + k * self.target(name)
        return body

    def expressions(self, p: dict) -> dict[str, np.ndarray]:
        out = {}
        for name, units in FACE.items():
            out[name] = sum(
                eth_k * k * self.target(f"expression/units/{eth}/{unit_name}")
                for eth, eth_k in p["ethnicity"].items()
                for unit_name, k in units.items()
            )
        return out

    def skin_matrix(self, bones: list[str]) -> np.ndarray:
        w = np.zeros((self.n, len(bones)))
        for mh, pairs in self.weights.items():
            for i, k in pairs:
                w[i, bones.index(bone_for(mh))] += k
        total = w.sum(1, keepdims=True)
        w[total[:, 0] == 0, bones.index("head")] = 1
        # The clavicle barely moves in the app; let part of the shoulder follow the arm instead.
        return w / w.sum(1, keepdims=True)

    def fit_to(self, body, frames, target_frames, weights, bones):
        """Bend and stretch a body so its joints land on the shared skeleton."""
        pos, rot, parent = frames
        tpos, trot, _ = target_frames
        child = {}
        for b in bones:
            if parent[b] and "Twist" not in b and not b.endswith("Eye"):
                child.setdefault(parent[b], b)
        out = np.zeros_like(body)
        for k, b in enumerate(bones):
            s = np.eye(3)
            c = child.get(b)
            if c and ("Arm" in b or "Index" in b or "Middle" in b or "Ring" in b or "Little" in b):
                s[0, 0] = np.linalg.norm(tpos[c] - tpos[b]) / np.linalg.norm(pos[c] - pos[b])
            m = trot[b] @ s @ rot[b].T
            out += weights[:, [k]] * ((body - pos[b]) @ m.T + tpos[b])
        return out

    def person(self, name: str, p: dict, shared):
        body = self.shape(p) * 0.1
        faces = {k: v * 0.1 for k, v in self.expressions(p).items()}
        frames = bone_frames(self.joints(body))
        bones = list(frames[0])
        w = self.skin_matrix(bones)
        if shared is None:
            lift = 1.0 - frames[0]["hips"][1]
            body = body + np.array([0, lift, 0])
            frames = bone_frames(self.joints(body))
            shared = frames
        else:
            # Same shoulder width first, then joint by joint.
            width = lambda f: f["leftUpperArm"][0] - f["rightUpperArm"][0]  # noqa: E731
            body = body * (width(shared[0]) / width(frames[0])) ** 0.6
            frames = bone_frames(self.joints(body))
            body = self.fit_to(body, frames, shared, w, bones)
        return body, faces, w, bones, shared

    def build(self, name: str, out: Path, shared):
        p = PEOPLE[name]
        body, faces, w, bones, shared = self.person(name, p, shared)
        pos, rot, parent = shared
        g = Glb()
        for b in bones:
            q = parent[b]
            offset = pos[b] if q is None else rot[q].T @ (pos[b] - pos[q])
            g.g["nodes"].append({"name": b, "translation": offset.tolist()})
        for i, b in enumerate(bones):
            if parent[b] is None:
                g.g["scenes"][0]["nodes"].append(i)
            else:
                node = g.g["nodes"][bones.index(parent[b])]
                node.setdefault("children", []).append(i)
        inv = []
        for b in bones:
            m = np.eye(4)
            m[:3, :3] = rot[b].T
            m[:3, 3] = -rot[b].T @ pos[b]
            inv.append(m.T.astype(np.float32).reshape(-1))
        g.g["skins"].append(
            {
                "joints": list(range(len(bones))),
                "skeleton": bones.index("hips"),
                "inverseBindMatrices": g.accessor(np.array(inv), "MAT4"),
            }
        )

        px = lambda f: cv2.imread(  # noqa: E731
            str(self.assets / "textures" / f), cv2.IMREAD_UNCHANGED
        )
        proxy = lambda f: Garment(self.assets / "proxies" / f"{f}.pack")  # noqa: E731
        shirt = proxy(f"outfit_{p['shirt']}")
        hidden = self.under(shirt)
        floor = pos["hips"][1] - 0.12

        def keep(verts, face):
            return verts[face[1]][:, 1].max() > floor

        skin_img = cv2.resize(px(p["skin"])[..., :3], (2048, 2048))
        g.mesh = lambda *a, **k: self.mesh(g, *a, **k)
        body_faces = [
            f
            for f in self.faces
            if f[0] == "body" and keep(body, f) and not all(hidden[i] for i in f[1])
        ]
        hair_mesh = proxy(f"hair_{p['hair']}")
        self.paint_skin(skin_img, body, body_faces, hair_mesh.fit(body), p, pos)
        g.mesh(
            "skin", body, self.uvs, body_faces, w, faces, texture=skin_img, quality=82, rough=0.5
        )

        def attach(part, garment, *, morph=True, limit=False, loose=0.0, **mat):
            v = garment.fit(body)
            if loose:
                v = v + loose * self.normals(v, garment.faces)
            gw = (w[garment.refs] * np.clip(garment.w, 0, 1)[..., None]).sum(1)
            gw = gw / gw.sum(1, keepdims=True)
            fs = [f for f in garment.faces if not limit or keep(v, f)]
            shapes = {k: garment.follow(d) for k, d in faces.items()} if morph else {}
            g.mesh(part, v, garment.uvs, fs, gw, shapes, **mat)

        attach(
            "shirt",
            shirt,
            morph=False,
            limit=True,
            texture=self.plain_cloth(p),
            quality=60,
            rough=0.9,
            two_sided=True,
            loose=0.007,
        )
        hair = px(f"hair_{p['hair']}.png")
        hair[..., :3] = (hair[..., :3] * np.array(p["hair_color"][::-1])).astype(np.uint8)
        # Give see-through texels the hair's colour, or strands get pale edges.
        solid = hair[hair[..., 3] > 250][:, :3].mean(0)
        hair[hair[..., 3] < 235, :3] = solid * 0.8
        attach(
            "hair",
            hair_mesh,
            morph=False,
            texture=hair,
            quality=80,
            rough=0.7,
            mask=0.35,
            two_sided=True,
        )
        attach(
            "brows",
            proxy(f"eyebrows_{p['brows']}"),
            texture=px(f"eyebrows_{p['brows']}.png"),
            quality=85,
            rough=0.8,
            blend=True,
            two_sided=True,
        )
        attach(
            "lashes",
            proxy(f"eyelashes_{p['lashes']}"),
            quality=85,
            rough=0.8,
            blend=True,
            texture=px(f"eyelashes_{p['lashes']}.png"),
            two_sided=True,
        )
        attach(
            "teeth",
            proxy("teeth_teeth_base"),
            texture=px("teeth_teeth_base.png")[..., :3],
            quality=75,
            rough=0.35,
        )
        self.eyes(g, body, bones, px(p["eyes"]))
        path = out / f"{name}.glb"
        g.save(path)
        print(f"{path}: {path.stat().st_size / 1e6:.2f} MB, {len(g.g['meshes'])} parts")
        return shared

    def paint_skin(self, img, body, faces, hair, p, pos):
        """Dark scalp under the hair, so it never glints between strands, and a dark mouth."""
        top = pos["head"][1] + 0.03  # and not the ears
        head = {i for f in faces for i in f[1] if body[i][1] > top and abs(body[i][0]) < 0.079}
        amount = np.zeros(self.n)
        for i in head:
            near = np.sort(np.linalg.norm(hair - body[i], axis=1))[:3].mean()
            amount[i] = np.clip((0.0125 - near) / 0.006, 0, 1)
        size = img.shape[0]
        mask = np.zeros((size, size), np.float32)
        for _, fv, ft in faces:
            if not all(i in head for i in fv) or not amount[fv].any():
                continue
            uv = self.uvs[ft] * [size, -size] + [0, size]
            for a, b in ((1, 2), (2, 3)) if len(fv) == 4 else ((1, 2),):
                t = uv[[0, a, b]]
                x0, y0 = np.floor(t.min(0)).astype(int) - 1
                x1, y1 = np.ceil(t.max(0)).astype(int) + 2
                gx, gy = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1))
                m = np.linalg.inv(np.vstack([t.T, np.ones(3)]))
                bary = np.einsum("ij,jyx->iyx", m, np.stack([gx, gy, np.ones_like(gx)]))
                ok = (bary > -0.05).all(0)
                val = np.einsum("i,iyx->yx", amount[[fv[0], fv[a], fv[b]]], bary)
                ys, xs = np.clip(gy[ok], 0, size - 1), np.clip(gx[ok], 0, size - 1)
                mask[ys, xs] = np.maximum(mask[ys, xs], val[ok])
        mask = cv2.GaussianBlur(mask, (0, 0), 5)[..., None] * 0.93
        dark = np.array([22, 24, 30]) * 1.0
        out = img * (1 - mask) + dark * mask
        inside = (img[..., 2].astype(int) - img[..., 1] > 78) & (img[..., 2] > 150)
        inside = cv2.dilate(inside.astype(np.uint8), np.ones((7, 7), np.uint8)).astype(np.float32)
        rows, cols = np.mgrid[0:size, 0:size] / size
        face = (cols > 0.64) & (rows < 0.8)  # the lips themselves stay as they are
        inside = np.where(face, 0, inside)[..., None]
        img[:] = np.clip(out * (1 - 0.72 * inside), 0, 255).astype(np.uint8)

    def under(self, garment) -> np.ndarray:
        """Body points covered by a garment. Dropping them stops skin showing through cloth."""
        flag = np.zeros(self.n, bool)
        for key, a in garment.extra.items():
            if "elete" in key or "ide" in key:
                flag[a[a < self.n]] = True
        return flag

    def plain_cloth(self, p):
        """Plain knitted cloth: hands and faces read best against one calm, dark colour."""
        rng = np.random.default_rng(7)
        noise = rng.normal(0, 1, (1024, 1024)).astype(np.float32)
        weave = cv2.GaussianBlur(noise, (0, 0), 0.8) * 1.6 + cv2.GaussianBlur(noise, (0, 0), 9) * 7
        img = np.array(p["shirt_color"][::-1]) * (1 + 0.05 * weave[..., None])
        return np.clip(img * 255, 0, 255).astype(np.uint8)

    @staticmethod
    def normals(verts, faces):
        out = np.zeros_like(verts)
        for _, fv, _ in faces:
            for a, b in ((1, 2), (2, 3)) if len(fv) == 4 else ((1, 2),):
                n = np.cross(verts[fv[a]] - verts[fv[0]], verts[fv[b]] - verts[fv[0]])
                for i in (fv[0], fv[a], fv[b]):
                    out[i] += n
        length = np.linalg.norm(out, axis=1, keepdims=True)
        return out / np.where(length == 0, 1, length)

    def eyes(self, g, body, bones, img):
        verts, uvs, faces = read_obj(self.data / "eyes" / "high-poly" / "high-poly.obj")
        lines = (
            (self.data / "eyes" / "high-poly" / "high-poly.mhclo").read_text("utf-8").splitlines()
        )
        start = next(i for i, x in enumerate(lines) if x.startswith("verts"))
        scale = {}
        for x in lines[:start]:
            q = x.split()
            if q and q[0] in ("x_scale", "y_scale", "z_scale"):
                scale["xyz".index(q[0][0])] = (int(q[1]), int(q[2]), float(q[3]))
        s = np.array([abs(body[a][i] - body[b][i]) / d for i, (a, b, d) in sorted(scale.items())])
        v = []
        for x in lines[start + 1 : start + 1 + len(verts)]:
            q = x.split()
            if len(q) == 1:
                v.append(body[int(q[0])])
            else:
                r, k, o = [int(i) for i in q[:3]], np.array(q[3:6], float), np.array(q[6:9], float)
                v.append((body[r] * k[:, None]).sum(0) + o * s)
        v = np.array(v)
        w = np.zeros((len(v), len(bones)))
        w[v[:, 0] > 0, bones.index("leftEye")] = 1
        w[v[:, 0] <= 0, bones.index("rightEye")] = 1
        # The outer shell (cornea) is drawn from a see-through patch in the texture's corner.
        faces = [
            f for f in faces if not (uvs[f[2]][:, 0].min() > 0.85 and uvs[f[2]][:, 1].max() < 0.15)
        ]
        g.mesh("eyes", v, uvs, faces, w, {}, texture=img[..., :3], quality=90, rough=0.3)

    def mesh(
        self,
        g,
        name,
        verts,
        uvs,
        faces,
        weights,
        morphs,
        *,
        texture,
        quality,
        rough,
        mask=None,
        blend=False,
        two_sided=False,
    ):
        normals = self.normals(verts, faces)
        tris = [
            [(fv[0], ft[0]), (fv[a], ft[a]), (fv[b], ft[b])]
            for _, fv, ft in faces
            for a, b in (((1, 2), (2, 3)) if len(fv) == 4 else ((1, 2),))
        ]
        index, order = {}, []
        flat = []
        for tri in tris:
            for corner in tri:
                if corner not in index:
                    index[corner] = len(order)
                    order.append(corner)
                flat.append(index[corner])
        vi = np.array([c[0] for c in order])
        ti = np.array([c[1] for c in order])
        uv = uvs[ti].astype(np.float32)
        uv[:, 1] = 1 - uv[:, 1]
        ww = weights[vi]
        top = np.argsort(-ww, axis=1)[:, :4]
        tw = np.take_along_axis(ww, top, 1)
        tw = tw / tw.sum(1, keepdims=True)
        attrs = {
            "POSITION": g.accessor(verts[vi].astype(np.float32), "VEC3", target=34962, bounds=True),
            "NORMAL": g.accessor(normals[vi].astype(np.float32), "VEC3", target=34962),
            "TEXCOORD_0": g.accessor(uv, "VEC2", target=34962),
            "JOINTS_0": g.accessor(top.astype(np.uint8), "VEC4", target=34962),
            "WEIGHTS_0": g.accessor(tw.astype(np.float32), "VEC4", target=34962),
        }
        mat = {
            "name": name,
            "doubleSided": two_sided,
            "pbrMetallicRoughness": {
                "metallicFactor": 0,
                "roughnessFactor": rough,
                "baseColorTexture": {"index": g.texture(texture, quality)},
            },
        }
        if mask is not None:
            mat["alphaMode"], mat["alphaCutoff"] = "MASK", mask
        elif blend:
            mat["alphaMode"] = "BLEND"
        g.g["materials"].append(mat)
        prim = {
            "attributes": attrs,
            "material": len(g.g["materials"]) - 1,
            "indices": g.accessor(np.array(flat, np.uint32), "SCALAR", target=34963),
        }
        mesh = {"name": name, "primitives": [prim]}
        if morphs:
            prim["targets"] = [{"POSITION": g.sparse(d[vi])} for d in morphs.values()]
            mesh["extras"] = {"targetNames": list(morphs)}
        g.g["meshes"].append(mesh)
        g.g["nodes"].append({"name": f"mesh_{name}", "mesh": len(g.g["meshes"]) - 1, "skin": 0})
        g.g["scenes"][0]["nodes"].append(len(g.g["nodes"]) - 1)


def main() -> None:
    mh, assets, out = (Path(a) for a in sys.argv[1:4])
    out.mkdir(parents=True, exist_ok=True)
    b = Builder(mh, assets)
    shared = None
    for name in PEOPLE:
        shared = b.build(name, out, shared)


if __name__ == "__main__":
    main()
