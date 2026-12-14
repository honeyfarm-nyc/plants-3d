# PlantFactory via PF2B

The Windows desktop app and CLI can request a static FBX from a **running PF2B 2.0.3 bridge** on the same machine. The regular editor continues to use the native Plants 3D engine. Neither command starts PlantFactory or Blender. A normal PlantFactory window without the bridge cannot accept these requests.

PF2B documents [Browse via PlantFactory](https://pf2b.roberd.net/workflow/browse_via_plantfactory/) and its [FBX and texture pipeline](https://pf2b.roberd.net/support/pf2b_under_the_hood/). Plants 3D uses that extension's installed export script and local bridge protocol. This integration depends on internals of version 2.0.3. It does not provide a standalone headless PlantFactory engine.

## Export the current plant

Use **Export PF2B plant** in Studio and choose a parent folder. From a checkout, the equivalent command is

```powershell
node apps/cli/pf2b.js C:\PlantExports
```

The parent must already exist. This mode leaves the current seed and document selection alone. PF2B applies its own export settings. If the local bridge is unavailable the operation fails without a native substitution.

## Generate from a tree or plant file

Use this mode only with a dedicated worker session. It replaces the plant loaded in that session and changes its seed. Keep unsaved artist work in a separate session.

```powershell
$env:PLANTS_3D_PF2B_DEDICATED = "1"
node apps/cli/pf2b.js C:\PlantExports "C:\PlantCatalog\Tree.tpf" 42
```

With this setting the desktop button becomes **Generate from TPF**. Pick a local TPF file and an export folder. The job uses the editor seed (1–999999999). The host chooses the plant geometry, materials and current preset. Native branch edits do not apply. The FBX is an external asset and is not loaded into the native editor.

## Local setup and verification

- The default bridge address is 127.0.0.1 port 9001. Use PLANTS_3D_PF2B_PORT for a custom port. The bridge executes local scripts. Use a trusted, local-only session and avoid concurrent requests from other applications.
- The host searches the Blender user extensions folders under APPDATA. Set PLANTS_3D_PF2B to a trusted absolute extension directory to override discovery. The extension and catalog are never bundled.
- Each job creates a unique PF2B-* directory. Preserve the FBX, its JSON sidecar, any exported texture files and the plants-3d.json receipt together. The receipt requires a matching bridge sidecar and basic FBX header and length checks. It does not certify visual quality, texture completeness or redistribution rights. Failed jobs can leave partial files without a receipt.
- The default tests check missing bridges and missing outputs. With Python available, TEST_INSTALLED_PF2B=1 also exercises the installed exporter using simulated PlantFactory calls. This test does not generate a real plant.
