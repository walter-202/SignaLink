"""Close-fitting swept hairstyle for the SignaLink avatar.

Coordinates follow the GLB builder: Y up, Z forward, metres.  Hair is one
watertight shell following the supplied skull surface. Broad swept ridges and
fine grooves are modelled into that shell, so no detached tubular locks are
needed. This is static skinned geometry, not simulated hair dynamics.
"""
from __future__ import annotations

import math
from typing import Callable

import numpy as np
import trimesh
from scipy.interpolate import PchipInterpolator

HeadSurface = Callable[[float, float], np.ndarray]

SKULL_TOP = 2.105
_LEVELS = [1.555, 1.60, 1.65, 1.70, 1.76, 1.82, 1.90, 1.98, 2.04, 2.105]
_WIDTH = PchipInterpolator(_LEVELS, [0., .10, .16, .197, .221, .235, .227, .185, .127, 0.])
_FRONT = PchipInterpolator(_LEVELS, [.0, .095, .139, .166, .177, .178, .17, .14, .087, 0.])
_BACK = PchipInterpolator(_LEVELS, [.0, .075, .12, .154, .178, .19, .18, .15, .092, 0.])
_HAIRLINE = PchipInterpolator(
    [0., .34, .66, .92, 1.17, 1.48, 1.85, 2.45, math.pi],
    [1.975, 1.980, 1.938, 1.858, 1.830, 1.842, 1.820, 1.782, 1.768],
)


def _smoothstep(value: float) -> float:
    value = max(0., min(1., float(value)))
    return value * value * (3. - 2. * value)


def _default_surface(phi: float, y: float) -> np.ndarray:
    """Preview fallback; production passes avatar_head.head_surface instead."""
    w = float(_WIDTH(y))
    depth = float((_FRONT if math.cos(phi) >= 0 else _BACK)(y))
    return np.array((w * math.sin(phi), y, .010 + depth * math.cos(phi)))


def _hairline(phi: float) -> float:
    """A swept frontal edge, tapered temples, and a compact occipital edge."""
    angle = abs(phi)
    # The sideburn stops in front of the ear; it does not descend over the ear.
    y = float(_HAIRLINE(angle))
    # A shallow asymmetrical part follows the swept front rather than a ruler.
    frontal = max(math.cos(phi), 0.) ** 5
    return y + frontal * (.009 * math.sin(phi * 2.) + .004 * math.sin(phi * 5.))


def _surface(phi: float, t: float, head_surface: HeadSurface) -> tuple[np.ndarray, np.ndarray]:
    boundary = _hairline(phi)
    progress = math.sin(t * math.pi / 2.) ** 2
    inner_y = SKULL_TOP - (SKULL_TOP - boundary) * progress
    skull = np.asarray(head_surface(phi, inner_y), dtype=float)
    radial = np.array((skull[0] / .198 ** 2, (inner_y - 1.83) / .275 ** 2, (skull[2] - .010) / .175 ** 2))
    inner_normal = radial / max(float(np.linalg.norm(radial)), 1e-9)
    # A round crown has its own modest volume above the skull apex. Merely
    # offsetting a pole-based head mesh would copy its pointed silhouette.
    outer_y = 2.128 - (2.128 - boundary) * progress
    crown_radius = math.sqrt(max(0., 1. - ((outer_y - 1.880) / .248) ** 2))
    outer = np.array((.206 * crown_radius * math.sin(phi), outer_y,
                      .006 + .174 * crown_radius * math.cos(phi)))
    skin = np.asarray(head_surface(phi, min(outer_y, SKULL_TOP)), dtype=float)
    radial = np.array((skin[0] / .198 ** 2, (outer_y - 1.83) / .275 ** 2, (skin[2] - .010) / .175 ** 2))
    normal = radial / max(float(np.linalg.norm(radial)), 1e-9)
    snug = skin + normal * .010
    for axis in (0, 2):
        if abs(outer[axis] - (.010 if axis == 2 else 0.)) < abs(snug[axis] - (.010 if axis == 2 else 0.)):
            outer[axis] = snug[axis]
    blend = np.clip((t - .77) / .23, 0., 1.)
    blend = blend * blend * (3. - 2. * blend)
    outer = (1. - blend) * outer + blend * snug
    front = max(math.cos(phi), 0.)
    flow = phi + .96 * (1. - t) ** 1.32
    envelope = max(math.sin(math.pi * t), 0.) ** .70
    # Narrow sculpted grooves run along the side and back of the scalp.
    broad = .0032 * (.5 + .5 * math.cos(8. * flow)) ** 2.8 * (1. - front ** 3)
    fine = .00055 * (.5 + .5 * math.cos(24. * flow + .45 * math.sin(8. * flow))) ** 3
    outer += normal * envelope * (broad + fine)
    # Swept front clumps follow a diagonal side-part instead of stacking as
    # horizontal bands. Ridges are shallow displacements of the cap itself.
    x, y = float(outer[0]), float(outer[1])
    front_fade = max(0., 1. - _smoothstep((y - 2.115) / .018)) * _smoothstep((y - 1.975) / .020)
    swept = []
    for start, offset, height in ((-.115, -.020, .013), (-.078, .018, .016), (-.038, .055, .012)):
        center_x = start + 1.05 * (y - 1.990) + .85 * (y - 1.990) ** 2 + offset
        distance = x - center_x
        swept.append((distance, height))
    relief = sum(height * math.exp(-(distance / .020) ** 2) for distance, height in swept)
    grooves = sum(.0042 * math.exp(-((distance - .023) / .006) ** 2) for distance, _ in swept[:2])
    part_distance = x - (.035 + .58 * (y - 2.025))
    part_line = .0040 * math.exp(-(part_distance / .0055) ** 2)
    relief = (relief - grooves - part_line) * front_fade
    root_fade = max(math.sin(math.pi * t), 0.) ** .30
    outer += normal * front ** 3 * relief * root_fade * math.exp(-(x / .25) ** 8)
    outer[1] += .004 * front ** 3 * envelope * math.exp(-((x + .08) / .13) ** 2) * math.exp(-((y - 2.10) / .065) ** 2)
    # Small lateral bias gives the crown a side sweep without enlarging the back.
    outer[0] -= .018 * front ** 2 * envelope
    inner = skull + inner_normal * .0015
    return outer, inner


def scalp_mesh(head_surface: HeadSurface | None = None, segments: int = 192, rings: int = 96) -> trimesh.Trimesh:
    """Return a connected closed scalp shell with integrated combed volumes."""
    head_surface = head_surface or _default_surface
    vertices: list[np.ndarray] = []
    faces: list[list[int]] = []
    # A single vertex at each pole avoids coincident seam vertices and zero-area
    # triangles; periodic angular rings share their first/last indices.
    for shell in range(2):
        point = _surface(0., 0., head_surface)[shell]
        vertices.append(point)
        for row in range(1, rings + 1):
            for col in range(segments):
                phi = -math.pi + 2. * math.pi * col / segments
                vertices.append(_surface(phi, row / rings, head_surface)[shell])
    shell_size = 1 + rings * segments
    for shell in range(2):
        offset = shell * shell_size
        for col in range(segments):
            faces.append([offset, offset + 1 + col, offset + 1 + (col + 1) % segments])
        for row in range(rings - 1):
            a = offset + 1 + row * segments
            b = a + segments
            for col in range(segments):
                nxt = (col + 1) % segments
                faces.extend(([a + col, b + col, a + nxt], [a + nxt, b + col, b + nxt]))
    # Rim joins the outer and inner lower loops; normals will orient all faces
    # consistently, with the inner shell facing the skull.
    outer_rim = 1 + (rings - 1) * segments
    inner_rim = shell_size + outer_rim
    for col in range(segments):
        nxt = (col + 1) % segments
        faces.extend(([outer_rim + col, outer_rim + nxt, inner_rim + col],
                      [outer_rim + nxt, inner_rim + nxt, inner_rim + col]))
    mesh = trimesh.Trimesh(vertices=np.asarray(vertices), faces=np.asarray(faces), process=True)
    trimesh.repair.fix_normals(mesh)
    if mesh.volume < 0:
        mesh.invert()
    return mesh


def build_hair(head_surface: HeadSurface | None = None) -> list[tuple[str, trimesh.Trimesh, str]]:
    """Builder API: (stable node name, mesh, material role) for each hair part."""
    surface=head_surface or _default_surface
    return [("Hair_ContinuousCap", scalp_mesh(surface), "base")]
