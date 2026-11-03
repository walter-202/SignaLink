"""Measure GLB structure, surface attachment and volume under animation.

This is a geometric audit, not a physics simulation, an artistic similarity score,
or linguistic validation. Run against the exact GLB delivered to the browser.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from itertools import combinations
from types import SimpleNamespace

import numpy as np
import trimesh
from scipy.interpolate import LinearNDInterpolator
from scipy.spatial import cKDTree
from scipy.spatial.transform import Rotation, Slerp

from audit_signalink_glb_v4 import get_accessor, read_glb


ANATOMICAL = ("HeadFace", "Ear_", "HandMesh", "ContinuousCap", "JacketSleeves", "Neck_SkinnedMesh")
FEATURES = ("Sclera", "Iris", "Pupil", "Mouth", "UpperLip", "LowerLip")


def volume(vertices, faces):
    a, b, c = (vertices[faces[:, i]] for i in range(3))
    return float(np.einsum("ij,ij->i", a, np.cross(b, c)).sum() / 6)


def triangle_area(vertices, faces):
    a, b, c = (vertices[faces[:, i]] for i in range(3))
    return np.linalg.norm(np.cross(b - a, c - a), axis=1) * .5


def local_matrix(node):
    if "matrix" in node:
        return np.asarray(node["matrix"], float).reshape(4, 4).T
    m = np.eye(4)
    m[:3, :3] = Rotation.from_quat(node.get("rotation", [0, 0, 0, 1])).as_matrix() @ np.diag(node.get("scale", [1, 1, 1]))
    m[:3, 3] = node.get("translation", [0, 0, 0])
    return m


def section_component_count(vertices, faces, origin, normal):
    """Count separate digit contours above the knuckles without a renderer."""
    mesh = trimesh.Trimesh(vertices=vertices, faces=faces, process=False)
    segments = trimesh.intersections.mesh_plane(mesh, normal, origin)
    if not len(segments):
        return 0
    points = segments.reshape(-1, 3)
    parent = list(range(len(points)))
    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    def union(a, b):
        a, b = root(a), root(b)
        if a != b:
            parent[b] = a
    for a, b in cKDTree(points).query_pairs(1e-5):
        union(a, b)
    for i in range(len(segments)):
        union(i * 2, i * 2 + 1)
    return len({root(i) for i in range(len(points))})


def facial_surface_projection(vertices):
    front = vertices[vertices[:, 2] > np.median(vertices[:, 2])]
    xy, inverse_xy = np.unique(np.round(front[:, :2], 9), axis=0, return_inverse=True)
    z = np.full(len(xy), -np.inf)
    np.maximum.at(z, inverse_xy, front[:, 2])
    return LinearNDInterpolator(xy, z)


def audit(path: Path, samples_per_clip: int = 9):
    # Hash and decode one immutable snapshot, even if a modelling process later
    # replaces the candidate at the same path while this audit is still running.
    raw = path.read_bytes()
    gltf, binary = read_glb(SimpleNamespace(read_bytes=lambda: raw))
    nodes = gltf["nodes"]
    read = lambda i: np.asarray(get_accessor(gltf, binary, i))
    parents = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}
    errors, observations = [], []
    inverse = [read(s["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1) for s in gltf.get("skins", [])]
    meshes = []
    topology, normal_report, weight_report = {}, {}, {}

    for i, node in enumerate(nodes):
        if "mesh" not in node:
            continue
        mesh_def = gltf["meshes"][node["mesh"]]
        for primitive_index, prim in enumerate(mesh_def["primitives"]):
            a = prim["attributes"]
            name = node.get("name", str(i))
            if primitive_index:
                name += f"/primitive-{primitive_index}"
            v, f = read(a["POSITION"]), read(prim["indices"]).reshape(-1, 3).astype(int)
            geom = trimesh.Trimesh(vertices=v, faces=f, process=False)
            welded = trimesh.Trimesh(vertices=v, faces=f, process=True)
            tracked = any(token in name for token in ANATOMICAL)
            if tracked:
                signed = volume(v, f)
                topology[name] = {"watertight": bool(welded.is_watertight), "consistent_winding": bool(welded.is_winding_consistent), "signed_volume_m3": signed, "outward_winding": signed > 0, "vertices": len(v), "triangles": len(f)}
                if not welded.is_watertight or not welded.is_winding_consistent or signed <= 0:
                    errors.append(f"{name}: non-closed, inconsistent or inward anatomical surface")
                if 'HeadFace' in name:
                    # Closed/manifold meshes can still fold over themselves in
                    # feature annuli. Check the face's frontal signing region,
                    # away from the silhouette and the back of the skull.
                    tri=v[f];center=tri.mean(axis=1)
                    cross=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])
                    front=(tri[:,:,2].min(axis=1)>.10)&(abs(center[:,0])<.15)&(center[:,1]>1.68)&(center[:,1]<1.97)
                    inverted=int(np.count_nonzero(front&(cross[:,2]<-1e-12)))
                    topology[name]['front_projected_inverted_triangles']=inverted
                    if inverted:
                        errors.append(f'{name}: {inverted} folded triangles in the frontal facial surface')
            if "NORMAL" in a:
                n = read(a["NORMAL"])
                lengths = np.linalg.norm(n, axis=1)
                valid = lengths > 1e-7
                alignment = np.einsum("ij,ij->i", n[valid] / lengths[valid, None], geom.vertex_normals[valid])
                normal_report[name] = {"finite": bool(np.isfinite(n).all()), "unit_length_max_error": float(abs(lengths - 1).max()), "fraction_opposite_to_geometry": float(np.mean(alignment < 0))}
                if not np.isfinite(n).all() or np.any(~valid) or np.mean(alignment < 0) > .001:
                    errors.append(f"{name}: invalid normals or normals opposite to geometric winding")
            joints = weights = None
            if "skin" in node:
                joints, weights = read(a["JOINTS_0"]).astype(int), read(a["WEIGHTS_0"])
                invalid = (weights < -1e-7).any(axis=1) | (abs(weights.sum(axis=1) - 1) > 1e-4)
                bad_joint = (joints >= len(gltf["skins"][node["skin"]]["joints"])) | (joints < 0)
                weight_report[name] = {"invalid_weight_vertices": int(invalid.sum()), "out_of_range_joint_slots": int(bad_joint.sum())}
                if invalid.any() or bad_joint.any():
                    errors.append(f"{name}: invalid weights or joint indices")
            morphs = []
            for target in prim.get("targets", []):
                delta = read(target["POSITION"])
                if delta.shape != v.shape or not np.isfinite(delta).all():
                    errors.append(f"{name}: non-finite morph delta")
                if "NORMAL" in target:
                    dn = read(target["NORMAL"])
                    if dn.shape != v.shape or not np.isfinite(dn).all():
                        errors.append(f"{name}: invalid normal morph delta")
                morphs.append(delta)
            if morphs and any("NORMAL" not in target for target in prim["targets"]):
                observations.append(f"{name}: morph targets have positions only; animated surface normals are not corrected by this GLB")
            meshes.append({"node": i, "name": name, "vertices": v, "faces": f, "joints": joints, "weights": weights, "morphs": morphs, "defaults": node.get("weights", mesh_def.get("weights", [0.] * len(morphs))), "tracked": tracked})

    def world_matrices(pose):
        cache = {}
        def world(i):
            if i not in cache:
                m = local_matrix(pose[i])
                cache[i] = world(parents[i]) @ m if i in parents else m
            return cache[i]
        return np.asarray([world(i) for i in range(len(nodes))])

    def deformed(mesh, pose, worlds):
        v = mesh["vertices"].copy()
        morph_weights = pose[mesh["node"]].get("weights", mesh["defaults"])
        for w, delta in zip(morph_weights, mesh["morphs"]):
            v += float(w) * delta
        homogeneous = np.c_[v, np.ones(len(v))]
        if mesh["joints"] is None:
            return (worlds[mesh["node"]] @ homogeneous.T).T[:, :3]
        skin = nodes[mesh["node"]]["skin"]
        matrices = worlds[gltf["skins"][skin]["joints"]] @ inverse[skin]
        return (np.einsum("nkjl,nl->nkj", matrices[mesh["joints"]], homogeneous) * mesh["weights"][:, :, None]).sum(axis=1)[:, :3]

    rest_worlds = world_matrices(nodes)
    rest = {m["name"]: deformed(m, nodes, rest_worlds) for m in meshes}
    digital_structure = {}
    node_by_name = {n.get("name"): i for i, n in enumerate(nodes)}
    for side in ("Left", "Right"):
        names = [side + finger + "Proximal" for finger in ("Little", "Ring", "Middle", "Index")]
        distal_names = [side + finger + "Distal" for finger in ("Little", "Ring", "Middle", "Index")]
        if any(name not in node_by_name for name in names + distal_names):
            errors.append(f"{side}: four named non-thumb finger chains are required")
            continue
        roots = np.asarray([rest_worlds[node_by_name[name]][:3, 3] for name in names])
        distals = np.asarray([rest_worlds[node_by_name[name]][:3, 3] for name in distal_names])
        pairs = [{"fingers": [names[i], names[j]], "distance_m": float(np.linalg.norm(roots[i] - roots[j]))} for i, j in combinations(range(4), 2)]
        coincident = [p for p in pairs if p["distance_m"] < .008]
        if coincident:
            errors.append(f"{side}: non-thumb finger roots overlap within 8mm: " + ", ".join("/".join(p["fingers"]) for p in coincident))
        hand_mesh = next((m for m in meshes if side in m["name"] and "HandMesh" in m["name"]), None)
        normal = np.mean(distals - roots, axis=0)
        normal /= max(np.linalg.norm(normal), 1e-9)
        origin = roots.mean(axis=0) + normal * .065
        contours = section_component_count(rest[hand_mesh["name"]], hand_mesh["faces"], origin, normal) if hand_mesh else None
        digital_structure[side] = {"non_thumb_root_count": len(roots), "minimum_root_distance_m": min(p["distance_m"] for p in pairs), "root_distances": pairs, "mesh_digit_contours_65mm_above_knuckles": contours, "expected_contours": 4}
        if contours != 4:
            errors.append(f"{side}: hand geometry has {contours} separate digit contours above the knuckles, expected 4")
    face = next((m for m in meshes if "HeadFace" in m["name"]), None)
    attachment = {}
    if face:
        fv = rest[face["name"]]
        surface = facial_surface_projection(fv)
        for mesh in meshes:
            if not any(token in mesh["name"] for token in FEATURES):
                continue
            v = rest[mesh["name"]]
            gap = v[:, 2] - surface(v[:, :2])
            valid = np.isfinite(gap)
            if not valid.any():
                observations.append(f"{mesh['name']}: no samples project onto the face")
                continue
            gap = gap[valid]
            attachment[mesh["name"]] = {"surface_gap_min_m": float(gap.min()), "surface_gap_median_m": float(np.median(gap)), "surface_gap_max_m": float(gap.max()), "fraction_in_front_of_skin": float(np.mean(gap > .0005)), "measurement": "front projection onto rest facial surface; eyes intentionally intersect skin"}
            # Closed lens eyes can legitimately have many front vertices and a
            # single buried back pole. A vertex-count fraction alone would call
            # that intentional geometry detached, so use the actual gap range.
            if "Sclera" in mesh["name"] and (gap.min() > .003 or gap.max() < -.001):
                observations.append(f"{mesh['name']}: eye appears fully detached or fully buried in facial surface projection")
            if any(x in mesh["name"] for x in ("Mouth", "Lip")) and (gap.max() > .015 or gap.min() < -.006):
                observations.append(f"{mesh['name']}: mouth/lip offset exceeds facial surface attachment tolerance")

    volume_ranges = {}
    rest_areas = {}
    for m in meshes:
        if m["tracked"]:
            rv = rest[m["name"]]
            rest_areas[m["name"]] = triangle_area(rv, m["faces"])
            volume_ranges[m["name"]] = {"rest_volume_m3": abs(volume(rv, m["faces"])), "min_volume_ratio": 1., "max_volume_ratio": 1., "min_triangle_area_ratio": 1., "max_collapsed_triangles": 0, "max_severely_compressed_triangles": 0}
    sampled = 0
    dynamic_attachment = {}
    for clip in gltf.get("animations", []):
        channels = []
        for channel in clip["channels"]:
            sampler = clip["samplers"][channel["sampler"]]
            times, values = read(sampler["input"]).ravel(), read(sampler["output"])
            target = channel["target"]
            if target["path"] == "weights":
                count = len(gltf["meshes"][nodes[target["node"]]["mesh"]]["primitives"][0].get("targets", []))
                values = values.reshape(-1, count)
            channels.append((target, times, values, sampler.get("interpolation", "LINEAR")))
        if not channels:
            continue
        duration = max(times[-1] for _, times, _, _ in channels)
        for time in np.linspace(0, duration, samples_per_clip):
            pose = [dict(n) for n in nodes]
            for target, times, values, interpolation in channels:
                t = np.clip(time, times[0], times[-1])
                if interpolation == "CUBICSPLINE":
                    raise ValueError("CUBICSPLINE must be evaluated exactly before auditing this model")
                if interpolation == "STEP":
                    value = values[max(0, np.searchsorted(times, t, side="right") - 1)]
                elif target["path"] == "rotation":
                    value = Slerp(times, Rotation.from_quat(values))([t]).as_quat()[0]
                else:
                    value = np.asarray([np.interp(t, times, values[:, k]) for k in range(values.shape[1])])
                pose[target["node"]][target["path"]] = value
            worlds = world_matrices(pose)
            mouth_pose = {}
            for m in meshes:
                out = deformed(m, pose, worlds)
                if clip.get("name") == "DEMO_MOUTH_OPEN" and ("HeadFace" in m["name"] or any(token in m["name"] for token in ("Mouth", "UpperLip", "LowerLip"))):
                    mouth_pose[m["name"]] = out
                if not np.isfinite(out).all() or abs(out).max() >= 3:
                    errors.append(f"{clip['name']} at {time:.3f}s: {m['name']} non-finite or outside 3m bounds")
                    continue
                if not m["tracked"]:
                    continue
                stat = volume_ranges[m["name"]]
                signed_volume = volume(out, m["faces"])
                ratio = abs(signed_volume) / max(stat["rest_volume_m3"], 1e-12)
                if signed_volume <= 0:
                    errors.append(f"{clip['name']} at {time:.3f}s: {m['name']} has non-positive enclosed signed volume")
                if ratio < stat["min_volume_ratio"]:
                    stat["min_volume_ratio"] = ratio
                    stat["min_volume_at"] = {"clip": clip["name"], "time_s": float(time)}
                if ratio > stat["max_volume_ratio"]:
                    stat["max_volume_ratio"] = ratio
                    stat["max_volume_at"] = {"clip": clip["name"], "time_s": float(time)}
                rest_area = rest_areas[m["name"]]
                valid = rest_area > 1e-10
                area_ratio = triangle_area(out, m["faces"])[valid] / rest_area[valid]
                if area_ratio.min() < stat["min_triangle_area_ratio"]:
                    stat["min_triangle_area_ratio"] = float(area_ratio.min())
                    stat["min_triangle_area_at"] = {"clip": clip["name"], "time_s": float(time)}
                stat["max_collapsed_triangles"] = max(stat["max_collapsed_triangles"], int(np.sum(area_ratio < 1e-4)))
                stat["max_severely_compressed_triangles"] = max(stat["max_severely_compressed_triangles"], int(np.sum(area_ratio < .02)))
            if mouth_pose and face and face["name"] in mouth_pose:
                surface = facial_surface_projection(mouth_pose[face["name"]])
                for name, vertices in mouth_pose.items():
                    if name == face["name"]:
                        continue
                    gap = vertices[:, 2] - surface(vertices[:, :2])
                    gap = gap[np.isfinite(gap)]
                    if not len(gap):
                        continue
                    stat = dynamic_attachment.setdefault(name, {"clip": clip["name"], "surface_gap_min_m": float(gap.min()), "surface_gap_max_m": float(gap.max())})
                    stat["surface_gap_min_m"] = min(stat["surface_gap_min_m"], float(gap.min()))
                    stat["surface_gap_max_m"] = max(stat["surface_gap_max_m"], float(gap.max()))
            sampled += 1
    for name, stat in volume_ranges.items():
        if stat["min_volume_ratio"] < .75 or stat["max_volume_ratio"] > 1.25:
            observations.append(f"{name}: signed enclosed volume varies by more than 25% in sampled animation; inspect deformation, this is not proof of collision")
        if stat["max_severely_compressed_triangles"]:
            observations.append(f"{name}: {stat['max_severely_compressed_triangles']} triangles compress below 2% of their rest area in at least one sampled pose; inspect local skin pinching")
    for name, stat in dynamic_attachment.items():
        if stat["surface_gap_max_m"] > .015 or stat["surface_gap_min_m"] < -.006:
            observations.append(f"{name}: inspect lip/mouth attachment during the jaw-open morph; exceeds facial surface projection tolerance")
    return {"file": path.name, "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest(), "joint_counts": [len(s["joints"]) for s in gltf.get("skins", [])], "clips": len(gltf.get("animations", [])), "sampled_poses": sampled, "morph_deformation_included": True, "topology": topology, "normals": normal_report, "weights": weight_report, "digital_structure": digital_structure, "feature_attachment": attachment, "mouth_morph_attachment": dynamic_attachment, "animation_volume_ranges": volume_ranges, "errors": sorted(set(errors)), "observations": sorted(set(observations)), "geometry_gate": "FAIL" if errors else "REVIEW_REQUIRED", "dynamic_physics_simulated": False, "collision_detection_performed": False, "artistic_or_linguistic_validation": False}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("glb", type=Path)
    parser.add_argument("--json", type=Path)
    parser.add_argument("--samples-per-clip", type=int, default=9)
    args = parser.parse_args()
    if args.samples_per_clip < 2:
        parser.error("--samples-per-clip must be at least 2")
    report = audit(args.glb, args.samples_per_clip)
    if args.json:
        args.json.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps({key: report[key] for key in ("file", "sha256", "clips", "sampled_poses", "geometry_gate", "errors", "observations", "digital_structure", "feature_attachment", "mouth_morph_attachment", "animation_volume_ranges")}, indent=2))
    raise SystemExit(1 if report["errors"] else 0)
