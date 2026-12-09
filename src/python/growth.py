"""Seeded plant growth shared by the desktop editor and the CLI."""

import math

from foliage import foliage_points


GOLDEN_ANGLE = math.pi * (3 - math.sqrt(5))
UINT32 = 0xFFFFFFFF


def add(a, b):
    return [x + y for x, y in zip(a, b)]


def subtract(a, b):
    return [x - y for x, y in zip(a, b)]


def scale(vector, factor):
    return [value * factor for value in vector]


def between(a, b, t):
    return add(a, scale(subtract(b, a), t))


def centerline(segment, t):
    return add(between(segment["start"], segment["end"], t),
               scale(segment["bend"], 4 * t * (1 - t)))


def seeded_value(seed, segment_id, channel):
    """Match the original engine's unsigned 32-bit hash."""
    value = (seed ^ 0x811C9DC5) & UINT32
    for char in f"{segment_id}:{channel}":
        value = ((value ^ ord(char)) * 0x01000193) & UINT32
    value ^= value >> 16
    value = (value * 0x7FEB352D) & UINT32
    value ^= value >> 15
    value = (value * 0x846CA68B) & UINT32
    return (value ^ (value >> 16)) / 4294967296


def entry_fraction(start, end, volume, clearance=0):
    enter, leave = 0, 1
    for a, b, low, high in zip(start, end, volume["min"], volume["max"]):
        delta = b - a
        low, high = low - clearance, high + clearance
        if abs(delta) < 1e-12:
            if not low <= a <= high:
                return None
            continue
        first, second = (low - a) / delta, (high - a) / delta
        enter, leave = max(enter, min(first, second)), min(leave, max(first, second))
        if enter > leave:
            return None
    return enter


def overlaps_card(points, volume):
    return all(max(axis) >= low and min(axis) <= high
               for axis, low, high in zip(zip(*points), volume["min"], volume["max"]))


def grow(p, cuda=None):
    """Generate hierarchy and foliage from a project normalized by the caller."""
    height = p["height"] * (0.25 + 0.75 * p["age"])
    seed, wall, graph = p["seed"], p["wall"], p["graph"]
    obstacles = [volume for volume in p["volumes"] if volume["kind"] == "obstacle"]
    shades = [volume for volume in p["volumes"] if volume["kind"] == "shade"]
    pruned = set(p["pruned"])
    segments = []

    def add_segment(segment_id, parent, start, delta, radius, tip):
        if segment_id in pruned:
            return None
        end = add(start, p["pinned"].get(segment_id, delta))
        clearance = max(radius, tip)
        if wall is not None:
            end[0] = min(end[0], max(0, wall - clearance))
        if parent:
            fraction = 1
            for volume in obstacles:
                entry = entry_fraction(start, end, volume, clearance)
                if entry is not None:
                    fraction = min(fraction, max(0, entry - 0.0001))
            if fraction < 1:
                end = between(start, end, fraction)
        length = math.hypot(*subtract(end, start))
        if length < 0.000001:
            return None
        angle = seeded_value(seed, segment_id, "bend") * 2 * math.pi
        amount = length * p["curvature"] * (0.6 if parent else 0.3)
        override = p["bends"].get(segment_id)
        if override is None:
            bend = [math.cos(angle) * amount, -amount * 0.55 if parent else 0,
                    math.sin(angle) * amount]
        else:
            bend = scale(override, min(1, length * 0.23 / (math.hypot(*override) or 1)))
        if wall is not None:
            bend[0] = min(bend[0], max(0, wall - radius - max(start[0], end[0])))
        if parent and any(entry_fraction(start, end, volume, clearance + math.hypot(*bend))
                          is not None for volume in obstacles):
            bend = [0, 0, 0]
        item = dict(id=segment_id, parent=parent, start=start, end=end, bend=bend,
                    radius=radius, tip=tip)
        segments.append(item)
        return item

    def spatial_light(start, delta):
        end = add(start, delta)
        light = 1
        for volume in shades:
            if entry_fraction(start, end, volume) is not None:
                light *= 1 - volume["strength"] * 0.9
        return light

    def grow_twigs(parent):
        axis = subtract(parent["end"], parent["start"])
        from_trunk = parent["parent"] is None
        heading = math.atan2(axis[2], axis[0])
        for n, position in enumerate((0.38, 0.61, 0.8)[:p["twigs"]]):
            twig_id = f'{parent["id"]}/twig-{n + 1}'
            jitter = seeded_value(seed, twig_id, "angle")
            turn = (n * GOLDEN_ANGLE + jitter * 0.6 if from_trunk else
                    heading + (-1 if n % 2 else 1) * (0.55 + jitter * 0.5))
            start = centerline(parent, position)
            length = math.hypot(*axis) * (1 - position) * (0.24 * p["age"] if from_trunk else 0.72)
            length *= spatial_light(start, [math.cos(turn) * length, length * 0.55, math.sin(turn) * length])
            add_segment(twig_id, parent["id"], start,
                        [math.cos(turn) * length, length * 0.55, math.sin(turn) * length],
                        parent["radius"] * (1 - position) * 0.6, parent["radius"] * 0.045)

    trunk = add_segment("trunk", None, [0, 0, 0], [0, height, 0], height * 0.028, height * 0.002)
    count = math.ceil(p["branches"] * p["age"]) if graph["branches"] == "trunk" else 0
    for i in range(count):
        branch_id = f"branch-{i + 1}"
        fraction = i / max(1, p["branches"] - 1)
        angle = i * GOLDEN_ANGLE + (seeded_value(seed, branch_id, "angle") - 0.5) * 0.6
        maturity = min(1, p["branches"] * p["age"] - i)
        light = 1 - p["shade"] * 0.8 * max(0, math.cos(angle))
        reach = (height * p["spread"] * (0.3 - 0.23 * fraction) *
                 (0.8 + seeded_value(seed, branch_id, "reach") * 0.4) * light * maturity)
        start = centerline(trunk, 0.34 + 0.59 * fraction)
        reach *= spatial_light(start, [math.cos(angle) * reach, reach * 0.5, math.sin(angle) * reach])
        radius = reach * 0.05
        branch = add_segment(branch_id, "trunk", start,
                             [math.cos(angle) * reach,
                              reach * (0.35 + seeded_value(seed, branch_id, "rise") * 0.4),
                              math.sin(angle) * reach], radius, radius * 0.12)
        if branch and graph["twigs"] == "branches":
            grow_twigs(branch)
    if graph["twigs"] == "trunk" and p["age"] > 0:
        grow_twigs(trunk)

    parents = {item["parent"] for item in segments}
    layout = []
    for item in segments:
        item_id = item["id"]
        source = "trunk" if item_id == "trunk" else "twigs" if "/" in item_id else "branches"
        is_tip = item["parent"] is not None and item_id not in parents
        if graph["leaves"] != source and not (graph["leaves"] == "tips" and is_tip):
            continue
        length = min(p["leafSize"], math.hypot(*subtract(item["end"], item["start"])) * 0.65)
        for index in range(0, p["leaves"], 2 ** p["lod"]):
            center = centerline(item, (index + 1) / (p["leaves"] + 1))
            angle = index * GOLDEN_ANGLE + seeded_value(seed, item_id, "leaf") * 2 * math.pi
            layout.append((f"{item_id}/leaf-{index}", item_id, center, angle, length))

    leaves = []
    for (leaf_id, parent, *_), points in zip(layout, foliage_points(layout, cuda)):
        if ((wall is None or all(point[0] <= wall for point in points)) and
                not any(overlaps_card(points, volume) for volume in obstacles)):
            leaves.append(dict(id=leaf_id, parent=parent, points=points))
    return dict(segments=segments, leaves=leaves)
