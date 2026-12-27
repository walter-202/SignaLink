"""Select a bounded rehearsal set from authorized metadata, before loading features."""
from collections import Counter, defaultdict
import hashlib
import re
import heapq

from neural_checks import normalize, require


def _index(rows):
    require(1 <= len(rows) <= 10000, "Tamaño de versión inválido")
    people, index = {}, {}
    for row in rows:
        digest, split = row["sha256"], row["split"]
        who, gloss = normalize(row["participant"]), normalize(row["gloss"])
        require(re.fullmatch("[0-9a-f]{64}", digest) and digest not in index,
                "Toma repetida o inválida")
        require(split in ("train", "validation", "test") and people.setdefault(who, split) == split,
                "Participante en varios grupos")
        index[digest] = (gloss, who, split, normalize(row.get("region") or "BO"))
    return index


def allocate(counts, limit, parent=None):
    """Distribute the fixed-policy budget using only parent validation results."""
    fixed = {label: min(n, limit) for label, n in counts.items()}
    if not parent or "active" not in parent:
        return fixed, False
    active = parent["active"]
    labels = sorted(counts)
    require(isinstance(active, dict) and active.get("policy") == "validation/v1"
            and parent.get("labels") == labels and active.get("total") == len(labels),
            "Diagnóstico de origen incompatible")
    weights = active.get("weights")
    require(isinstance(weights, list) and len(weights) == len(labels)
            and all(type(p) in (float, int) and 0 <= p <= 1 for p in weights),
            "Prioridades inválidas")
    # Highest averages, one guaranteed exemplar per sign. Never exceed the
    # available cohort or 64, even for a very uncertain class.
    seats = dict.fromkeys(labels, 1)
    demand = {label: 1 + 4*p for label, p in zip(labels, weights)}
    queue = [(-demand[label]/2, label) for label in labels if counts[label] > 1]
    heapq.heapify(queue)
    for _ in range(sum(fixed.values()) - len(labels)):
        _, label = heapq.heappop(queue)
        seats[label] += 1
        if seats[label] < min(64, counts[label]):
            heapq.heappush(queue, (-demand[label]/(seats[label]+1), label))
    return seats, True


def select_replay(previous, current, limit, parent=None):
    """Reconstruct the memory each time, without retaining private feature copies."""
    require(type(limit) is int and 1 <= limit <= 64, "Límite por seña inválido")
    old, new = _index(previous), _index(current)
    require(all(new.get(k) == v for k, v in old.items()), "Versión de origen incompatible")
    groups = defaultdict(list)
    live = set()
    for digest, (label, person, split, region) in new.items():
        if split != "train":
            continue
        if digest not in old:
            live.add(digest)
        else:
            groups[label].append((digest, person, region))
    require(live and groups, "Faltan tomas de entrenamiento nuevas o anteriores")
    added = len(live)
    available = sum(map(len, groups.values()))
    counts = {label: len(pool) for label, pool in groups.items()}
    quotas, adaptive = allocate(counts, limit, parent)
    for label, pool in groups.items():
        # Prefer unseen people, then underrepresented regions. Ties are stable
        # across pagination, label order and the ordering of the input files.
        people, regions = Counter(), Counter()
        for _ in range(quotas[label]):
            item = min(pool, key=lambda x: (people[x[1]], regions[x[2]], x[0]))
            digest, person, region = item
            people[person] += 1
            regions[region] += 1
            live.add(digest)
            pool.remove(item)
    signature = hashlib.sha256("".join(sorted(live)).encode("ascii")).hexdigest()
    report = dict(limit=limit, available=available,
                  retained=len(live)-added, added=added, used=len(live),
                  selection_sha256=signature, policy="speaker-region/v1")
    if adaptive:
        ordered = sorted(quotas, key=lambda k: (-abs(quotas[k]-min(counts[k], limit)), k))
        shown = ordered if len(ordered) <= 64 else ordered[:20]
        report.update(policy="adaptive/v1", total=len(ordered), truncated=len(shown) < len(ordered),
                      allocation=[dict(label=k, available=counts[k], retained=quotas[k]) for k in shown])
    keep = [row for row in current if row["split"] != "train" or row["sha256"] in live]
    return keep, report
