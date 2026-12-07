# Asset tools

Scripts that turn third-party or generated 3D files into assets the SDK can use. They run outside
the browser and are not part of `npm run check`.

## `blend_to_glb.py`
Converts a creature from a `.blend` into a `.glb`:
- keeps the meshes you choose (`--keep`), swaps material variants (`--swap old=new`) and tints them (`--tint #rrggbb`);
- relinks missing textures by file name (`--textures DIR`) and turns unlit materials into lit ones;
- renames existing clips to the standard names (`--rename attack_1=attack_light`);
- **generates the missing standard animations** (idle, walk, run, jump, attack_heavy, hit, celebrate, ko)
  from the skeleton, for `--kind biped` or `--kind quadruped`; `--kind static` exports a model
  without a skeleton (the SDK animates it procedurally);
- simplifies heavy sculpts (`--decimate 0.015`) and applies modifiers such as mirrors on export;
- replaces procedural materials the web cannot carry with plain colors (`--recolor MESH=#rrggbb`);
- prints the `modelTransform.rotationY` that makes the creature face +Z.

```bash
python3 -m venv .bpy && .bpy/bin/pip install bpy     # Blender as a Python module (~400 MB)
.bpy/bin/python -I scripts/assets/blend_to_glb.py raptor.blend raptor.glb --kind biped \
    --keep raptor_scaly --rename attack_1=attack_light attack_2=attack_heavy
```

This is the script version of the "auto-rig and auto-animate" step of the AI asset studio
(ROADMAP, phase 5): a generated model will go through the same standard-name pipeline.

Always record where a model came from and its license in the game's `CREDITS.md`.
