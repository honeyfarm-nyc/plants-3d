"""Run inside a background Blender session against CLI-generated GLB fixtures."""
import sys
from pathlib import Path

import bpy


root = Path(sys.argv[sys.argv.index("--") + 1])
for mode in ("none", "growth", "wind"):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    status = bpy.ops.import_scene.gltf(filepath=str(root / f"{mode}.glb"))
    assert "FINISHED" in status
    objects = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    assert objects and all(obj.data.uv_layers for obj in objects)
    assert all(vertex.co.length < 250 for obj in objects for vertex in obj.data.vertices)
    materials = {material.name for obj in objects for material in obj.data.materials}
    assert materials == {"Bark", "Foliage"}, materials
    if mode != "none":
        assert len(bpy.data.actions) > 0
        assert any(obj.data.shape_keys and len(obj.data.shape_keys.key_blocks) > 1 for obj in objects)
    print(f"Plants 3D: verified {mode} GLB in Blender", flush=True)
