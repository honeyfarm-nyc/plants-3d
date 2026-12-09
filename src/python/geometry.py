"""Sweep tapered cross-sections along branch centerlines."""

import math

from growth import add, centerline, scale, spine_offset, subtract


def unit(vector):
    return scale(vector, 1 / math.hypot(*vector))


def cross(a, b):
    x, y, z = a
    u, v, w = b
    return [y * w - z * v, z * u - x * w, x * v - y * u]


def tangent(segment, t):
    direction = subtract(segment["end"], segment["start"])
    base = add(direction, scale(segment["bend"], 4 * (1 - 2 * t)))
    nodes = segment.get("nodes")
    return unit(add(base, spine_offset(nodes, t)[1]) if nodes else base)


def mesh(project, tree):
    vertices, uv, normals, wood, foliage, parts = [], [], [], [], [], []
    lod, wall = project["lod"], project["wall"]
    sides_by_kind = ((12, 8, 5), (8, 5, 3), (5, 3, 0))[lod]
    base_rings = (6, 4, 2)[lod]

    def vertex(point, texture, normal):
        if wall is not None:
            point[0] = min(point[0], wall)
        vertices.append(point)
        uv.append(texture)
        normals.append(normal)
        return len(vertices)

    for segment in tree["segments"]:
        segment_id, parent = segment["id"], segment["parent"]
        sides = sides_by_kind[0 if parent is None else 2 if "/" in segment_id else 1]
        if not sides:
            continue
        reference = [1, 0, 0] if abs(tangent(segment, 0.5)[1]) > 0.95 else [0, 1, 0]
        first, stride = len(vertices) + 1, sides + 1
        length = math.hypot(*subtract(segment["end"], segment["start"]))
        rings = base_rings * (len(segment["nodes"]) + 1 if segment.get("nodes") else 1)
        for ring in range(rings + 1):
            fraction = ring / rings
            center = centerline(segment, fraction)
            direction = tangent(segment, fraction)
            transverse = cross(reference, direction)
            u = unit(transverse if math.hypot(*transverse) > 1e-8 else cross([0, 0, 1], direction))
            v = cross(direction, u)
            radius = segment["tip"] + (segment["radius"] - segment["tip"]) * (1 - fraction) ** 1.25
            for side in range(sides + 1):
                angle = 2 * math.pi * (side % sides) / sides
                normal = add(scale(u, math.cos(angle)), scale(v, math.sin(angle)))
                vertex(add(center, scale(normal, radius)), [side / sides, fraction * length], normal)
                if side < sides and ring < rings:
                    index = first + ring * stride + side
                    wood.append([index, index + 1, index + stride + 1, index + stride])
        for end in (0, 1):
            normal = scale(tangent(segment, end), 1 if end else -1)
            cap = []
            for i in range(sides):
                angle = 2 * math.pi * i / sides
                cap.append(vertex(vertices[first + end * rings * stride + i - 1][:],
                                  [0.5 + 0.5 * math.cos(angle), 0.5 + 0.5 * math.sin(angle)], normal))
            wood.append(cap if end else cap[::-1])
        parts.append(dict(id=segment_id, parent=parent, first=first - 1,
                          count=len(vertices) - first + 1, pivot=segment["start"]))

    textures = ([0.5, 0], [0, 0.5], [0.5, 1], [1, 0.5])
    for leaf in tree["leaves"]:
        points = leaf["points"]
        first = len(vertices)
        normal = unit(cross(subtract(points[1], points[0]), subtract(points[2], points[0])))
        face = [vertex(point[:], texture, normal) for point, texture in zip(points, textures)]
        foliage.append(face)
        parts.append(dict(id=leaf["id"], parent=leaf["parent"], first=first,
                          count=len(face), pivot=points[0]))
    return dict(vertices=vertices, uv=uv, normals=normals, wood=wood, foliage=foliage, parts=parts)
