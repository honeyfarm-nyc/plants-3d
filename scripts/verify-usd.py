"""Validate .usda files written by Plants 3D with OpenUSD (pip install usd-core): every registered validator,
mesh topology, material bindings, Y-up meters, and the extent. Prints one JSON summary per file."""
import json
import sys

from pxr import Usd, UsdGeom, UsdShade, UsdValidation

validators = UsdValidation.ValidationRegistry().GetOrLoadAllValidators()
context = UsdValidation.ValidationContext(validators)
for path in sys.argv[1:]:
    stage = Usd.Stage.Open(path)
    errors = [error.GetMessage() for error in context.Validate(stage)]
    meshes = [UsdGeom.Mesh(prim) for prim in stage.Traverse() if prim.IsA(UsdGeom.Mesh)]
    for mesh in meshes:
        ok, reason = UsdGeom.Mesh.ValidateTopology(mesh.GetFaceVertexIndicesAttr().Get(),
                                                    mesh.GetFaceVertexCountsAttr().Get(), len(mesh.GetPointsAttr().Get()))
        if not ok:
            errors.append(f"{mesh.GetPath()}: {reason}")
        if not UsdShade.MaterialBindingAPI(mesh.GetPrim()).ComputeBoundMaterial()[0]:
            errors.append(f"{mesh.GetPath()}: no bound material")
    bound = UsdGeom.BBoxCache(Usd.TimeCode.Default(), ["default"]).ComputeWorldBound(stage.GetDefaultPrim()).GetRange()
    print(json.dumps({
        "path": path, "errors": errors, "validators": len(validators), "upAxis": UsdGeom.GetStageUpAxis(stage),
        "metersPerUnit": UsdGeom.GetStageMetersPerUnit(stage), "meshes": [mesh.GetPrim().GetName() for mesh in meshes],
        "min": list(bound.GetMin()), "max": list(bound.GetMax())}))
