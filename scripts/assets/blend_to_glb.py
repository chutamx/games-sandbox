"""
Convert a rigged creature from a .blend file into a .glb the SDK can animate.

It keeps the chosen meshes, renames the clips it finds to the standard animation names, and
generates the standard clips the file is missing (idle, walk, run, jump, attack_heavy, hit,
celebrate) procedurally from the skeleton, for bipeds or quadrupeds. It is the first,
script-based version of the "auto-animate" step of the asset studio (ROADMAP, phase 5).

Bones are found by name (the common Blender convention): root, spine, torso, neck1/neck2, head,
tail0..tailN, thigh.l/r with leg1.l/r below, and for quadrupeds arm_upper.l/r with arm_lower.l/r.

Run with Blender's Python module (pip install bpy) or Blender itself:

    python -I blend_to_glb.py IN.blend OUT.glb --kind quadruped \
        [--keep MESH_NAME ...] [--rename attack_1=attack_light ...] [--only idle,walk]

It prints the modelTransform.rotationY that makes the creature face +Z (the SDK's "front").
"""
import argparse
import math
import sys

import bpy
from mathutils import Quaternion, Vector

FPS = 24
STANDARD = ['idle', 'walk', 'run', 'jump', 'attack_heavy', 'hit', 'celebrate', 'ko']


def parse():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    p = argparse.ArgumentParser()
    p.add_argument('src')
    p.add_argument('dst')
    p.add_argument('--kind', choices=['biped', 'quadruped', 'static'], required=True,
                   help="'static' exports a model without skeleton (the SDK animates it procedurally)")
    p.add_argument('--keep', nargs='*', default=None, help='mesh objects to keep (default: all)')
    p.add_argument('--rename', nargs='*', default=[], help='existing clip renames, old=new')
    p.add_argument('--only', default=None, help='comma list of clips to generate (default: missing ones)')
    p.add_argument('--overwrite', action='store_true', help='regenerate clips even if they already exist')
    p.add_argument('--textures', default=None, help='folder to relink missing images from (by file name)')
    p.add_argument('--swap', nargs='*', default=[], help='material swaps on every mesh, old=new')
    p.add_argument('--tint', default=None, help='#rrggbb multiplied into every base color')
    p.add_argument('--decimate', type=float, default=None, help='keep this fraction of the polygons (e.g. 0.02 for sculpts)')
    p.add_argument('--recolor', nargs='*', default=[], help='MESH=#rrggbb: replace a mesh material with a plain lit color')
    return p.parse_args(argv)


class Rig:
    def __init__(self, arm):
        self.arm = arm
        self.inv = arm.matrix_world.to_3x3().inverted()
        bones = arm.data.bones

        def world(name):
            return arm.matrix_world @ bones[name].head_local

        tails = sorted([b.name for b in bones if b.name.startswith('tail')])
        front = world('head') if 'head' in bones else world(bones[0].name)
        back = world(tails[-1]) if tails else world('root')
        f = front - back
        f.z = 0
        self.fwd = f.normalized()
        self.up = Vector((0, 0, 1))
        self.lat = self.fwd.cross(self.up).normalized()
        self.tails = tails
        self.size = (front - back).length

    def has(self, name):
        return name in self.arm.pose.bones

    def _local_axis(self, name, axis_world):
        a = (self.inv @ axis_world).normalized()
        return (self.arm.data.bones[name].matrix_local.to_3x3().inverted() @ a).normalized()

    def rot(self, name, axis_world, angle, frame):
        if not self.has(name):
            return
        pb = self.arm.pose.bones[name]
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = Quaternion(self._local_axis(name, axis_world), angle)
        pb.keyframe_insert('rotation_quaternion', frame=frame)

    def move(self, name, offset_world, frame):
        if not self.has(name):
            return
        pb = self.arm.pose.bones[name]
        a = self.inv @ offset_world
        pb.location = self.arm.data.bones[name].matrix_local.to_3x3().inverted() @ a
        pb.keyframe_insert('location', frame=frame)


def build(rig, name, seconds, pose, loop=True):
    """Create action `name` by sampling pose(rig, t in [0,1), frame) over `seconds`."""
    arm = rig.arm
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = Quaternion()
        pb.location = Vector()
    action = bpy.data.actions.new(name)
    arm.animation_data_create()
    arm.animation_data.action = action
    n = max(2, round(seconds * FPS))
    step = 2
    for f in list(range(0, n, step)) + [n]:
        t = (f / n) % 1.0 if loop else min(1.0, f / n)
        pose(rig, t, f)
    action.use_fake_user = True
    return action


D = math.radians


def tail_sway(rig, amp, t, f, speed=1.0):
    for i, b in enumerate(rig.tails):
        rig.rot(b, rig.up, D(amp) * math.sin(2 * math.pi * speed * t - i * 0.6), f)


def legs(rig, kind, t, f, swing, knee, speed=1.0):
    p = 2 * math.pi * speed * t
    pairs = [('thigh.l', 'leg1.l', 0.0), ('thigh.r', 'leg1.r', math.pi)]
    if kind == 'quadruped':
        pairs += [('arm_upper.l', 'arm_lower.l', math.pi), ('arm_upper.r', 'arm_lower.r', 0.0)]
    for upper, lower, ph in pairs:
        rig.rot(upper, rig.lat, D(swing) * math.sin(p + ph), f)
        rig.rot(lower, rig.lat, -D(knee) * max(0.0, math.cos(p + ph)), f)


def bob(rig, amount, t, f, speed=2.0):
    rig.move('root', rig.up * (-amount * rig.size * 0.5 * (1 - math.cos(2 * math.pi * speed * t)) * 0.5), f)


def generators(kind):
    def idle(rig, t, f):
        p = 2 * math.pi * t
        rig.rot('torso', rig.lat, D(1.5) * math.sin(p), f)
        rig.rot('neck1', rig.lat, D(3) * math.sin(p + 0.8), f)
        rig.rot('head', rig.up, D(6) * math.sin(p * 0.5), f)
        tail_sway(rig, 5, t, f)

    def walk(rig, t, f):
        legs(rig, kind, t, f, 22, 30)
        tail_sway(rig, 7, t, f)
        rig.rot('neck1', rig.lat, D(3) * math.sin(4 * math.pi * t), f)
        bob(rig, 0.02, t, f)

    def run(rig, t, f):
        legs(rig, kind, t, f, 38, 55)
        tail_sway(rig, 10, t, f)
        rig.rot('neck1', rig.lat, D(6) * math.sin(4 * math.pi * t), f)
        rig.rot('torso', rig.lat, D(4) * math.sin(4 * math.pi * t), f)
        bob(rig, 0.04, t, f)

    def jump(rig, t, f):
        for upper, lower in [('thigh.l', 'leg1.l'), ('thigh.r', 'leg1.r'), ('arm_upper.l', 'arm_lower.l'), ('arm_upper.r', 'arm_lower.r')]:
            rig.rot(upper, rig.lat, D(25), f)
            rig.rot(lower, rig.lat, -D(40), f)
        rig.rot('neck1', rig.lat, -D(8), f)
        tail_sway(rig, 3, t, f)

    def attack_heavy(rig, t, f):
        # Charge: lower the head, lunge forward, come back.
        k = math.sin(math.pi * min(1.0, t / 0.6)) if t < 0.6 else 0.0
        rig.rot('neck1', rig.lat, D(22) * k, f)
        rig.rot('neck2', rig.lat, D(12) * k, f)
        rig.rot('torso', rig.lat, D(6) * k, f)
        rig.move('root', rig.fwd * (0.12 * rig.size * k), f)

    def hit(rig, t, f):
        k = math.sin(math.pi * t) * (1 - t)
        rig.rot('torso', rig.lat, -D(10) * k, f)
        rig.rot('neck1', rig.lat, -D(18) * k, f)
        rig.move('root', rig.fwd * (-0.06 * rig.size * k), f)

    def celebrate(rig, t, f):
        p = 2 * math.pi * t
        rig.rot('neck1', rig.lat, -D(15) * abs(math.sin(2 * p)), f)
        rig.rot('jaw', rig.lat, D(18) * abs(math.sin(2 * p)), f)
        tail_sway(rig, 18, t, f, speed=3)
        bob(rig, 0.06, t, f)

    def ko(rig, t, f):
        # Knocked out: roll onto the side, sink a little, legs and tail go limp. Holds the last frame.
        k = 1 - (1 - min(1.0, t / 0.8)) ** 3
        rig.rot('root', rig.fwd, D(80) * k, f)
        rig.move('root', rig.up * (-0.12 * rig.size * k), f)
        for upper, lower in [('thigh.l', 'leg1.l'), ('thigh.r', 'leg1.r'), ('arm_upper.l', 'arm_lower.l'), ('arm_upper.r', 'arm_lower.r')]:
            rig.rot(upper, rig.lat, D(15) * k, f)
            rig.rot(lower, rig.lat, -D(25) * k, f)
        rig.rot('neck1', rig.lat, D(20) * k, f)
        for b in rig.tails:
            rig.rot(b, rig.up, D(4) * k, f)

    return {
        'ko': (ko, 1.0, False),
        'idle': (idle, 2.4, True),
        'walk': (walk, 1.0, True),
        'run': (run, 0.55, True),
        'jump': (jump, 0.5, True),
        'attack_heavy': (attack_heavy, 0.8, False),
        'hit': (hit, 0.4, False),
        'celebrate': (celebrate, 1.4, True),
    }


def hex_linear(h):
    h = h.lstrip('#')
    return [((int(h[i:i + 2], 16) / 255) ** 2.2) for i in (0, 2, 4)] + [1.0]


def simplify_and_recolor(args):
    """Heavy sculpts become game meshes (Decimate); procedural materials the web cannot carry become
    plain lit colors. Modifiers are applied at export time (export_apply)."""
    for o in bpy.data.objects:
        if o.type != 'MESH':
            continue
        if args.decimate:
            mod = o.modifiers.new('gs_decimate', 'DECIMATE')
            mod.ratio = args.decimate
    for pair in args.recolor:
        name, color = pair.split('=')
        o = bpy.data.objects[name]
        m = bpy.data.materials.new(f'{name}_color')
        m.use_nodes = True
        bsdf = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        bsdf.inputs['Base Color'].default_value = hex_linear(color)
        bsdf.inputs['Roughness'].default_value = 0.7
        o.data.materials.clear()
        o.data.materials.append(m)


def fix_materials(args):
    """Relink images by name, swap material variants, and turn unlit (emission-only) materials into
    regular lit ones with the same image, so they look right under the game's lights."""
    import os
    if args.textures:
        for img in bpy.data.images:
            name = os.path.basename(bpy.path.abspath(img.filepath))
            candidate = os.path.join(args.textures, name)
            if name and os.path.exists(candidate):
                img.filepath = candidate
                img.reload()
    swaps = dict(pair.split('=') for pair in args.swap)
    for o in bpy.data.objects:
        if o.type != 'MESH':
            continue
        for slot in o.material_slots:
            if slot.material and slot.material.name in swaps:
                slot.material = bpy.data.materials[swaps[slot.material.name]]
    tint = None
    if args.tint:
        tint = hex_linear(args.tint)  # sRGB hex -> linear, as Blender stores colors
    used = {s.material for o in bpy.data.objects if o.type == 'MESH' for s in o.material_slots if s.material}
    for m in used:
        if not m.use_nodes:
            continue
        nt = m.node_tree
        out = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL' and n.is_active_output), None)
        surf = out.inputs['Surface'].links[0].from_node if out and out.inputs['Surface'].links else None
        if surf is not None and surf.type == 'EMISSION':
            src = surf.inputs['Color'].links[0].from_socket if surf.inputs['Color'].links else None
            bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
            bsdf.inputs['Roughness'].default_value = 0.8
            if src is not None:
                nt.links.new(src, bsdf.inputs['Base Color'])
            nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
            nt.nodes.remove(surf)
            surf = bsdf
        if tint and surf is not None and surf.type == 'BSDF_PRINCIPLED':
            base = surf.inputs['Base Color']
            if base.links:
                mix = nt.nodes.new('ShaderNodeMix')
                mix.data_type = 'RGBA'
                mix.blend_type = 'MULTIPLY'
                mix.inputs['Factor'].default_value = 1.0
                nt.links.new(base.links[0].from_socket, mix.inputs[6])
                mix.inputs[7].default_value = tint
                nt.links.new(mix.outputs[2], base)
            else:
                base.default_value = tint


def main():
    args = parse()
    bpy.ops.wm.open_mainfile(filepath=args.src)
    for o in list(bpy.data.objects):
        drop = o.type in ('CAMERA', 'LIGHT') or (o.type == 'MESH' and args.keep is not None and o.name not in args.keep)
        if drop:
            bpy.data.objects.remove(o, do_unlink=True)

    simplify_and_recolor(args)
    fix_materials(args)
    if args.kind == 'static':
        bpy.ops.export_scene.gltf(filepath=args.dst, export_format='GLB', export_animations=False, export_yup=True, export_apply=True)
        print('exported static model')
        return
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')

    for pair in args.rename:
        old, new = pair.split('=')
        bpy.data.actions[old].name = new
    junk = {'oga_preview', 'PoseLib', 'EmptyAction'}
    for a in list(bpy.data.actions):
        if a.name in junk:
            bpy.data.actions.remove(a)

    rig = Rig(arm)
    gens = generators(args.kind)
    wanted = args.only.split(',') if args.only else STANDARD
    for name in wanted:
        if name in bpy.data.actions and not args.overwrite:
            continue
        if name in bpy.data.actions:
            bpy.data.actions.remove(bpy.data.actions[name])
        fn, secs, loop = gens[name]
        build(rig, name, secs, fn, loop)
        print('generated', name)

    for a in bpy.data.actions:
        a.use_fake_user = True
    arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.rotation_quaternion = Quaternion()
        pb.location = Vector()

    bpy.ops.export_scene.gltf(
        filepath=args.dst,
        export_format='GLB',
        export_animations=True,
        export_animation_mode='ACTIONS',
        export_yup=True,
        export_apply=True,
    )
    # glTF front (+Z) is Blender -Y. Rotation about Y that turns the creature's forward to +Z.
    fx, fz = rig.fwd.x, -rig.fwd.y
    print('clips', sorted(a.name for a in bpy.data.actions))
    print('suggested modelTransform.rotationY', round(math.atan2(-fx, fz), 3))


if __name__ == '__main__':
    main()
