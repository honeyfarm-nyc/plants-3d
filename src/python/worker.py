"""Plant growth worker with newline-delimited JSON on standard input and output."""

import json
import os
import sys
from functools import lru_cache

from growth import grow
from geometry import mesh


@lru_cache(maxsize=1)
def cuda_device():
    try:
        import cupy

        if cupy.cuda.runtime.getDeviceCount() < 1:
            return None, "no NVIDIA CUDA device was found"
        return cupy, None
    except Exception as error:
        return None, str(error)


def generate(request):
    backend = request.get("backend", os.environ.get("PLANTS3D_BACKEND", "cpu"))
    if backend not in ("auto", "cpu", "cuda"):
        raise ValueError("Generation backend must be cpu, auto, or cuda")
    ages = request["ages"]
    if not isinstance(ages, list) or not 1 <= len(ages) <= 120 or any(
        type(age) not in (int, float) or not 0 <= age <= 1 for age in ages
    ):
        raise ValueError("Expected between 1 and 120 maturity values in [0, 1]")
    project = request["project"]
    device, error = cuda_device() if backend != "cpu" else (None, None)
    if device is None and backend == "cuda":
        raise RuntimeError("CUDA unavailable. Install a compatible CuPy build and NVIDIA driver. " + error)
    def run(selected):
        if request.get("summary"):
            frames = []
            for age in ages:
                tree = grow({**project, "age": age}, selected)
                frames.append(dict(trunkHeight=tree["segments"][0]["end"][1],
                                   segments=len(tree["segments"]), leaves=len(tree["leaves"])))
            return dict(frames=frames)
        trees = [grow({**project, "age": age}, selected) for age in ages]
        result = dict(trees=trees)
        if request.get("includeMesh"):
            result["meshes"] = [mesh(project, tree) for tree in trees]
        return result

    try:
        result = run(device)
    except Exception as error:
        if device is None:
            raise
        if backend == "cuda":
            raise RuntimeError("CUDA generation failed. " + str(error)) from error
        result = run(None)
        device = None
    return dict(backend="cuda" if device is not None else "cpu", **result)


def main():
    for line in sys.stdin:
        request_id = None
        try:
            request = json.loads(line)
            request_id = request["id"]
            result = dict(id=request_id, result=generate(request))
            encoded = json.dumps(result, allow_nan=False, separators=(",", ":"))
        except (AttributeError, KeyError, TypeError, ValueError, RuntimeError, OSError) as error:
            encoded = json.dumps(dict(id=request_id, error=str(error)), separators=(",", ":"))
        print(encoded, flush=True)


if __name__ == "__main__":
    main()
