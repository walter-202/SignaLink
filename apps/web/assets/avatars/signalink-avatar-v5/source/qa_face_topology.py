"""Write reproducible topology and facial-relief facts for the shipped GLB."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import trimesh

from audit_signalink_glb_v4 import get_accessor, read_glb
from avatar_head import EYE_X, EYE_Y, WIDTH, create_head, relief


HEAD_SCALE = 0.94


def mesh_report(gltf: dict, binary: bytes, node_names: tuple[str, ...]) -> dict:
    result = {}
    for node in gltf["nodes"]:
        if node.get("name") not in node_names or "mesh" not in node:
            continue
        primitives = gltf["meshes"][node["mesh"]]["primitives"]
        vertices = np.asarray(get_accessor(gltf, binary, primitives[0]["attributes"]["POSITION"]))
        faces = np.asarray(get_accessor(gltf, binary, primitives[0]["indices"])).reshape(-1, 3)
        mesh = trimesh.Trimesh(vertices=vertices, faces=faces, process=True)
        result[node["name"]] = {
            "vertices": len(vertices),
            "triangles": len(faces),
            "watertight": bool(mesh.is_watertight),
            "consistent_winding": bool(mesh.is_winding_consistent),
            "volume_m3": abs(float(mesh.volume)),
        }
    return result


def make_report(asset: Path, structure_path: Path) -> dict:
    repository = Path(__file__).resolve().parents[6]
    asset = asset.resolve()
    raw = asset.read_bytes()
    gltf, binary = read_glb(SimpleNamespace(read_bytes=lambda: raw))
    head = create_head()
    structure = json.loads(structure_path.read_text())
    landmarks = {
        "brow_ridge": [(-EYE_X, EYE_Y + 0.043), (EYE_X, EYE_Y + 0.043)],
        "zygomatic_arch": [(-0.140, 1.810), (0.140, 1.810)],
        "temporal_hollow": [(-0.158, 1.900), (0.158, 1.900)],
        "mandibular_angle": [(-0.145, 1.658), (0.145, 1.658)],
        "menton": [(0.0, 1.608)],
        "maxillary_support": [(0.0, 1.745), (-0.080, 1.745), (0.080, 1.745)],
        "nasal_radix_dorsum_tip": [(0.0, 1.887), (0.0, 1.850), (0.0, 1.805), (0.0, 1.795)],
        "nasal_alae_and_columella": [(-0.031, 1.770), (0.031, 1.770), (0.0, 1.753)],
    }
    measured = {
        name: [
            {
                "x_m": float(x),
                "y_m": float(y),
                "outward_displacement_mm": round(float(relief(x, y)) * HEAD_SCALE * 1000, 2),
            }
            for x, y in points
        ]
        for name, points in landmarks.items()
    }
    # The study is informative context only. V5.27 restores the supplied
    # character's original jaw width rather than forcing a population ratio.
    avatar_cheek_width = 2.0 * float(WIDTH(1.820))
    avatar_jaw_width = 2.0 * float(WIDTH(1.660))
    reference_cheek_width_mm = 143.08
    reference_jaw_width_mm = 120.58
    reference_nose_width_mm = 35.60
    report_proportions = {
        "avatar": {
            "bizygomatic_width_m": round(avatar_cheek_width * HEAD_SCALE, 5),
            "gonial_width_m": round(avatar_jaw_width * HEAD_SCALE, 5),
            "gonial_to_bizygomatic_ratio": round(avatar_jaw_width / avatar_cheek_width, 4),
            "alar_parameter_envelope_to_bizygomatic_ratio": round((2.0 * (0.031 + 0.016)) / avatar_cheek_width, 4),
            "cranial_proportions": "original jaw width and hairline retained; no global lower-face deformation",
        },
        "comparison_reference": {
            "study": "Colombian young adults assessed by 3D stereophotogrammetry (male sample means)",
            "sample_size_total": 135,
            "gonial_to_bizygomatic_ratio": round(reference_jaw_width_mm / reference_cheek_width_mm, 4),
            "nose_to_bizygomatic_ratio": round(reference_nose_width_mm / reference_cheek_width_mm, 4),
            "caution": "Population and stylization differ; comparison is research context, not a target identity, clinical norm, or replacement for the supplied design.",
            "source": "https://doi.org/10.1055/s-0040-1712071",
        },
    }
    face_names = ("HeadFaceSculpted_Skinned", "Ear_Left", "Ear_Right")
    report = {
        "version": "V5.32",
        "asset": str(asset.relative_to(repository)),
        "bytes": len(raw),
        "sha256": hashlib.sha256(raw).hexdigest(),
        "coordinate_system": "Y up, +Z forward; metres",
        "surface_model": "one closed head skin with integrated maxillary and malar planes; balanced eyes, brows and smile",
        "regions": head.metadata["topology"]["anatomical_regions"],
        "topology": head.metadata["topology"],
        "measured_relief": measured,
        "proportion_comparison": report_proportions,
        "runtime_meshes": mesh_report(gltf, binary, face_names),
        "tested": {
            "sampled_animation_poses": structure["sampled_poses"],
            "geometry_errors": structure["errors"],
            "facial_fold_triangles": head.metadata["topology"]["facial_patch_inverted_triangles"],
        },
        "limitations": [
            "generated topology has not been manually retopologized",
            "visual similarity has not been scored",
            "not linguistically validated as LSB",
        ],
    }
    if set(report["runtime_meshes"]) != set(face_names):
        raise ValueError("Expected the face and both ears in the shipped GLB")
    return report


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("asset", type=Path)
    parser.add_argument("structure", type=Path)
    parser.add_argument("--json", type=Path, required=True)
    args = parser.parse_args()
    report = make_report(args.asset, args.structure)
    args.json.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
