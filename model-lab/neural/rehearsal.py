"""Select a bounded rehearsal set from authorized metadata, before loading features."""
from collections import Counter, defaultdict
import hashlib
import re

from train_lsb import normalize, require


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


def select_replay(previous, current, limit):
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
    for pool in groups.values():
        # Prefer unseen people, then underrepresented regions. Ties are stable
        # across pagination, label order and the ordering of the input files.
        people, regions = Counter(), Counter()
        for _ in range(min(limit, len(pool))):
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
    keep = [row for row in current if row["split"] != "train" or row["sha256"] in live]
    return keep, report
