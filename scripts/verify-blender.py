"""Imports Plants 3D GLBs with Blender's glTF importer and checks the wind attributes survive.

Usage: python verify-blender.py FILE.glb [FILE.glb ...]   (needs the bpy module: pip install bpy)

Prints one JSON line per file. Blender's importer is sensitive to Python's string-hash order, so
scripts/verify-blender.js runs this under several PYTHONHASHSEED values.
"""
import json
import struct
import sys

import bpy


def wind_metadata(path):
    with open(path, "rb") as handle:
        data = handle.read()
    length = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20:20 + length])
    return gltf["meshes"][0]["extras"]["plants3dWind"]


def check(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    if not meshes:
        raise AssertionError("no mesh imported")
    metadata = wind_metadata(path)
    result = {"path": path, "ok": True, "blender": bpy.app.version_string, "meshes": len(meshes)}
    for obj in meshes:
        attributes = obj.data.attributes
        for name in ("_BRANCH_PIVOT", "_WIND_WEIGHT", "_BRANCH_LEVEL", "_WIND_PHASE"):
            if name not in attributes:
                raise AssertionError(name + " missing on " + obj.name)
        count = len(obj.data.vertices)
        def x(name):
            values = [0.0] * (count * 3)
            attributes[name].data.foreach_get("vector", values)
            return values[0::3], values[1::3] + values[2::3]
        weights, weight_rest = x("_WIND_WEIGHT")
        levels, level_rest = x("_BRANCH_LEVEL")
        phases, _ = x("_WIND_PHASE")
        if any(value != 0 for value in weight_rest + level_rest):
            raise AssertionError("padding is not zero: the attributes were mixed up on import")
        if not all(0 <= weight <= 1 for weight in weights):
            raise AssertionError("_WIND_WEIGHT outside 0-1")
        if not all(level == int(level) and 0 <= level <= metadata["maxLevel"] for level in levels):
            raise AssertionError("_BRANCH_LEVEL is not a hierarchy level")
        if not all(0 <= phase < 1 for phase in phases):
            raise AssertionError("_WIND_PHASE outside 0-1")
    return result


failed = False
for path in sys.argv[1:]:
    try:
        print(json.dumps(check(path)))
    except Exception as error:  # report every file, then fail
        failed = True
        print(json.dumps({"path": path, "ok": False, "error": f"{type(error).__name__}: {error}"}))
sys.exit(1 if failed else 0)
