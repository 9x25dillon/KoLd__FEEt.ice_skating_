# Aurora athlete atelier

An additive art pass for the existing athlete, not a replacement skeleton.
The original `skater-athlete.glb` and `assets/source/skater-athlete.blend`
remain unchanged. The athlete and its source textures retain their existing
CC0 provenance in `../makehuman/README.md`. The Aurora SVG is original project art.

## Edit the costume

Open `aurora-embroidery.svg` in a vector editor. Gold paths become raised,
six-sided threads; circles become faceted stones. Keep the 800 × 1000 viewBox.
The importer intentionally supports only absolute `M`, `L`, and cubic `C`
commands, explicit stroke widths, and untransformed groups. Convert other
curves/shapes to that vocabulary before building. Unsupported features fail
clearly rather than silently changing the art.

From the repository root (Blender 5.3.1 used for this export):

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 1 \
  --python games/ice-run-godot/tools/build_atelier_athlete.py -- \
  --preview-dir /tmp/edgework-atelier-preview --samples 32 --resolution 1024
```

On a guarded workstation, request permission to run Blender; do not disable
the guard or change its allowlist without the owner's approval.

The builder writes `athlete-atelier.blend`, the adjacent JSON manifest and
`../../generated/skater-athlete-atelier.glb`. Open the packed `.blend` to edit
the geometry, materials, shape keys or rig directly. Rebuilding replaces these
derived files, so save manual Blender variations under a different name first.

## What moves and what stays unchanged

Each thread/stone samples the dress surface and blends that triangle's bone
weights. These are **skin weights**: how much each bone moves a vertex—for
example, a waist thread can follow both the hips and spine. At most four
normalized influences are exported per added vertex. There are no new bones.
The builder checks bone names/rest transforms, Blink, skin binding and normalized weights
again after importing its own export.

The Godot actor prefers the atelier GLB when loading the standard athlete;
missing atelier assets fall back to the original. Thread tint follows the
existing costume trim swatch. Existing cloth, hair and eye shaders still run
in Godot. Portable GLB material changes improve offline/other-engine shading,
but Blender lighting is not evidence of identical in-game rendering.

Godot's leg solver now protects zero-length targets and a bend direction
parallel to the hip-to-ankle line. It retains the last usable bend plane at
that singularity; it does not change simulation contacts, physics or scoring.
This is a numerical stability fix, not a claim of validated skating technique.

## Build evidence and remaining work

The recorded export has 60,496 triangles (48,520 original; 11,976 added), the
same 31 bones and Blink. All 993 SVG surface samples hit the bodice. The JSON
records the source/SVG hashes so these counts can be tied to this exact art.
The measured addition is under the builder's 24,000-triangle ceiling; this
ceiling is an art budget, not a measured frame-rate guarantee.

Preview images use the exported GLB, matching portrait lights/camera before
and after, and authored front/side knee-bend studies with fixed ankle targets.
Bent-knee studies settle the existing skirt panels against static leg capsules,
using the game's panel-length/radius conventions; they do not run its dynamic
cloth simulation. Without that adjustment, a static skirt intersects the thighs.
They are not game captures or motion-capture validation. The full-body views
help inspect the skates, knees, silhouette and dress deformation together.
CPU rendering uses eight threads and leaves the shared GPU free.

The original shoulder/neckline topology, facial rig and hair silhouette remain
future art work. In-engine moving-camera inspection and distance-based detail
reduction are still needed before calling this a production character finish.
No test suite or performance benchmark was run for this art pass.
Godot 4.7.2 accepted the changed actor in a syntax-only check and completed
asset import. Neither step is a moving-gameplay or visual shader check.
