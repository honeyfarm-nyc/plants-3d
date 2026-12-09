"""Compute leaf card positions in a batch on CUDA or on the CPU."""

import math


def foliage_points(layout, cuda=None):
    if not layout:
        return []
    if cuda is None:
        return [leaf_points(center, math.cos(angle) * length, math.sin(angle) * length, length)
                for _, _, center, angle, length in layout]

    values = cuda.asarray([(*center, angle, length) for _, _, center, angle, length in layout],
                          dtype=cuda.float64)
    center, angle, length = values[:, :3], values[:, 3], values[:, 4]
    x, z = cuda.cos(angle) * length, cuda.sin(angle) * length
    offsets = cuda.stack((
        cuda.zeros_like(center),
        cuda.stack((x * 0.5 - z * 0.24, length * 0.18, z * 0.5 + x * 0.24), axis=1),
        cuda.stack((x, length * 0.34, z), axis=1),
        cuda.stack((x * 0.5 + z * 0.24, length * 0.15, z * 0.5 - x * 0.24), axis=1),
    ), axis=1)
    return cuda.asnumpy(center[:, None, :] + offsets).tolist()


def leaf_points(center, x, z, length):
    a, b, c = center
    return [
        center,
        [a + (x * 0.5 - z * 0.24), b + length * 0.18, c + (z * 0.5 + x * 0.24)],
        [a + x, b + length * 0.34, c + z],
        [a + (x * 0.5 + z * 0.24), b + length * 0.15, c + (z * 0.5 - x * 0.24)],
    ]
