# PlantFactory via PF2B

Windows Studio offers **Generate from TPF** alongside the native editable generator. Choose a trusted local plant file, then an existing destination directory. Studio uses the current seed and a representative day for the selected season. The optional **Extra LODs** setting requests multiple resolutions. The output is an external FBX asset with textures. The native viewport and editable project remain unchanged.

## Private Windows worker

Each export runs a separate PlantFactory process on a private, noninteractive Windows desktop. This is unattended GUI automation. It never switches desktops, starts Blender or attaches to an open document. The worker exits after the export and stops its own process after a five-minute timeout.

Install PlantFactory, PF2B 2.0.3 and Python 3.10+ with pywin32 available in isolated Python mode. Set PLANTS_3D_PYTHON and PLANTS_3D_PLANTFACTORY to trusted absolute executable paths for nonstandard installs. The installed PF2B Python script performs the actual mesh export. The regular Plants 3D engine does not require these dependencies.

```powershell
node apps/cli/pf2b.js --isolated --lods C:\PlantExports "C:\PlantCatalog\Tree.tpf" 84 185
```

Use a seed from 1 to 999999999 and an optional day from 1 to 365. Individual species may ignore season controls. Check the PF2B sidecar for the reported season. Omit --lods for a single mesh. With --lods, the receipt lists the files, SHA-256 checksums, triangle counts and sizes. The exporter rejects missing levels and a last level with no triangle reduction. The number of levels depends on the source plant. Preserve the entire output directory including shared textures.

## Existing bridge mode

Set PLANTS_3D_PF2B_BRIDGE=1 to use a running local bridge in Studio. The CLI selects bridge mode when --isolated is omitted. No process starts in this mode. A normal PlantFactory window alone does not host a bridge.

PF2B documents [Browse via PlantFactory](https://pf2b.roberd.net/workflow/browse_via_plantfactory/) and its [FBX and texture pipeline](https://pf2b.roberd.net/support/pf2b_under_the_hood/). Plants 3D uses that extension's installed export script and local bridge protocol. This integration depends on internals of version 2.0.3. It does not provide a standalone headless PlantFactory engine.

## Export the current plant

Use **Export PF2B plant** in Studio and choose a parent folder. From a checkout, the equivalent command is

```powershell
node apps/cli/pf2b.js C:\PlantExports
```

The parent must already exist. This mode leaves the current seed and document selection alone. PF2B applies its own export settings. If the local bridge is unavailable the operation fails without a native substitution.

## Replace the active plant on a dedicated bridge

Use this mode only with a dedicated worker session. It replaces the plant loaded in that session and changes its seed. Keep unsaved artist work in a separate session.

```powershell
$env:PLANTS_3D_PF2B_DEDICATED = "1"
node apps/cli/pf2b.js C:\PlantExports "C:\PlantCatalog\Tree.tpf" 42
```

With both bridge settings the desktop button becomes **Generate from TPF**. Pick a local TPF file and an export folder. The job uses the editor seed (1–999999999). The host chooses the plant geometry, materials and current preset. Native branch edits do not apply. The FBX is an external asset and is not loaded into the native editor.

## Local setup and verification

- The default bridge address is 127.0.0.1 port 9001. Use PLANTS_3D_PF2B_PORT for a custom port. The bridge executes local scripts. Use a trusted, local-only session and avoid concurrent requests from other applications.
- The host searches the Blender user extensions folders under APPDATA. Set PLANTS_3D_PF2B to a trusted absolute extension directory to override discovery. The extension and catalog are never bundled.
- Each job creates a unique PF2B-* directory. Preserve the FBX, its JSON sidecar, any exported texture files and the plants-3d.json receipt together. The receipt requires a matching bridge sidecar and basic FBX header and length checks. It does not certify visual quality, texture completeness or redistribution rights. Failed jobs can leave partial files without a receipt.
- The default tests check missing bridges and missing outputs. With Python available, TEST_INSTALLED_PF2B=1 also exercises the installed exporter using simulated PlantFactory calls. This test does not generate a real plant.

## Installed plant preference

The desktop editor scans PlantCatalog and PlantFactory/Species under
ProgramData/e-onsoftware when it can load a TPF in an isolated or dedicated
session. Use PLANTS_3D_CATALOG and PLANTS_3D_SPECIES for alternate roots.
Rescan after installing assets. Discovery does not start PlantFactory.
The Installed plants panel prefers an exact scientific or common name match.
It prefers HD over LD and RT within the same catalog. Change the detail
filter or select an entry by hand. Search does not automatically pick a
different species. Turn off the preference to keep native selection.

Use the panel export button for this choice. The ordinary editor preview,
animation and GLB/OBJ/USD export controls always use native geometry. A
PlantFactory choice exports FBX via PF2B using the seed and season. Native
edits do not alter an installed TPF. A failed PF2B job reports the error.

    node apps/cli/catalog.js --search willow
    node apps/cli/catalog.js --detail LD --search trees
    node apps/cli/catalog.js --preset weeping-willow
    node apps/cli/catalog.js --preset weeping-willow --output dist --seed 84 --day 185
    node apps/cli/catalog.js --id ID_FROM_SEARCH --output dist --lods

Omit --output to inspect without generating. A preset with no installed
match falls back to native GLB. PF2B-specific options --day and --lods
require a matching model. Export by ID requires a currently installed model.
The CLI returns local paths. Keep results and library files private.
