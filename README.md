# Plants 3D

Plants 3D is an independent procedural vegetation modeling project. The first prototype generates a leafless tree from a seed and writes a Y-up Wavefront OBJ. It uses the Python standard library.

```powershell
python generate_tree.py tree.obj --seed 42 --height 8 --branches 22
```

Import the OBJ in Blender with Y as the source up axis. Height is the trunk height in meters. Each primary branch produces three twigs. The prototype exports intersecting tubes and has no bark materials or foliage.

## Development direction

1. Store the trunk, branches, and twigs as a hierarchy before meshing. Give branches persistent IDs so edits such as pruning and pinning can survive regeneration. [SpeedTree freehand techniques](https://docs.unity.com/en-us/speedtree-modeler/10/freehand)
2. Build a node editor and live preview around reusable trunk, branch, twig, and leaf generators. [Bentley PlantFactory](https://www.bentley.com/products/e-on-software/) · [SideFX Labs tree tools](https://www.sidefx.com/docs/houdini/labs/)
3. Add growth over time and scene inputs for shade, obstacles, and pruning. Test these on street trees growing beside buildings. [The Grove](https://www.thegrove3d.com/)
4. Derive lower-detail meshes from the same hierarchy, then use branch pivots and leaf weights for wind animation in target engines. [SpeedTree level of detail](https://docs.unity.com/en-us/speedtree-modeler/10/level-of-detail) · [SideFX foliage tools](https://www.sidefx.com/products/houdini/world-building/foliage/)
