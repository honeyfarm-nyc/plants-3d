import argparse
import math
import random
from pathlib import Path


def tree_obj(seed, height, branches):
    """Return a Y-up OBJ mesh in meters for a generic deciduous tree."""
    rng = random.Random(seed)
    vertices = []
    faces = []

    def add_tube(start, end, base_radius, tip_radius, sides):
        direction = [b - a for a, b in zip(start, end)]
        length = math.hypot(*direction)
        dx, dy, dz = (value / length for value in direction)
        horizontal = math.hypot(dx, dz)
        u = (dz / horizontal, 0, -dx / horizontal) if horizontal else (1, 0, 0)
        v = (dy * u[2], dz * u[0] - dx * u[2], -dy * u[0])
        first = len(vertices) + 1
        for center, radius in ((start, base_radius), (end, tip_radius)):
            for side in range(sides):
                angle = math.tau * side / sides
                vertices.append(tuple(
                    coordinate + radius * (a * math.cos(angle) + b * math.sin(angle))
                    for coordinate, a, b in zip(center, u, v)
                ))
        for side in range(sides):
            following = (side + 1) % sides
            faces.append((first + side, first + following,
                          first + sides + following, first + sides + side))
        faces.append(tuple(range(first + sides - 1, first - 1, -1)))
        faces.append(tuple(range(first + sides, first + 2 * sides)))

    add_tube((0, 0, 0), (0, height, 0), height * 0.027, height * 0.002, 12)
    golden_angle = math.pi * (3 - math.sqrt(5))
    for index in range(branches):
        fraction = index / max(1, branches - 1)
        elevation = height * (0.38 + 0.52 * fraction)
        angle = index * golden_angle + rng.uniform(-0.25, 0.25)
        reach = height * (0.26 - 0.19 * fraction) * rng.uniform(0.8, 1.2)
        x, z = math.cos(angle), math.sin(angle)
        rise = reach * rng.uniform(0.35, 0.65)
        radius = reach * 0.055
        add_tube((0, elevation, 0), (x * reach, elevation + rise, z * reach),
                 radius, radius * 0.12, 8)
        for position, side in ((0.45, -1), (0.68, 1), (0.84, -1)):
            start = (x * reach * position, elevation + rise * position, z * reach * position)
            twig_angle = angle + side * rng.uniform(0.6, 1.0)
            twig_length = reach * (1 - position) * 0.75
            end = (start[0] + math.cos(twig_angle) * twig_length,
                   start[1] + twig_length * 0.8,
                   start[2] + math.sin(twig_angle) * twig_length)
            add_tube(start, end, radius * (1 - position) * 0.65, radius * 0.05, 5)

    lines = ["# Plants 3D", "o Tree"]
    lines.extend(f"v {x:.9g} {y:.9g} {z:.9g}" for x, y, z in vertices)
    lines.extend("f " + " ".join(map(str, face)) for face in faces)
    return "\n".join(lines) + "\n"


def main():
    parser = argparse.ArgumentParser(description="Generate a procedural tree as a Wavefront OBJ.")
    parser.add_argument("output", type=Path, help="destination OBJ file")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--height", type=float, default=8.0, help="trunk height in meters")
    parser.add_argument("--branches", type=int, default=22, help="number of primary branches")
    args = parser.parse_args()
    if not 0.05 <= args.height <= 150:
        parser.error("--height must be between 0.05 and 150 meters")
    if not 0 <= args.branches <= 200:
        parser.error("--branches must be between 0 and 200")
    args.output.write_text(tree_obj(args.seed, args.height, args.branches), encoding="utf-8")


if __name__ == "__main__":
    main()
