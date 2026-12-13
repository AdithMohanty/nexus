"""
Hero still life for the landing page, rendered with Blender (Cycles).

    /Applications/Blender.app/Contents/MacOS/Blender -b -P scripts/art/hero.py -- --out public/art/hero.png [--preview]

A hand-arranged paper & clay composition in matte gouache colors: two crossing tubes
(the "old" and "new" program), a few spheres, hand-cut paper blades and lifted paper
cards, lit by one large soft window light. Shapes are jittered with noise so nothing
reads as perfectly geometric.
"""
import bpy, bmesh, math, random, sys
from mathutils import Vector, noise

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[argv.index("--out") + 1] if "--out" in argv else "/tmp/hero.png"
PREVIEW = "--preview" in argv
W, H = (2560, 1440)
random.seed(4)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def hexc(h, a=1.0):
    h = h.lstrip("#")
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
    return (*lin, a)

# ── materials: matte gouache with a little pigment variation and tooth ─────────
def gouache(name, base, rough=0.9, var=0.10, bump=0.06, scale=4.0, sheen=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = rough
    try: bsdf.inputs["Sheen Weight"].default_value = sheen
    except KeyError: pass
    tex = nt.nodes.new("ShaderNodeTexNoise"); tex.inputs["Scale"].default_value = scale; tex.inputs["Detail"].default_value = 6
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    c = hexc(base)
    lo = tuple(max(0, x * (1 - var)) for x in c[:3]) + (1,)
    hi = tuple(min(1, x * (1 + var)) for x in c[:3]) + (1,)
    ramp.color_ramp.elements[0].color = lo
    ramp.color_ramp.elements[1].color = hi
    nt.links.new(tex.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    grain = nt.nodes.new("ShaderNodeTexNoise"); grain.inputs["Scale"].default_value = 180; grain.inputs["Detail"].default_value = 2
    bmp = nt.nodes.new("ShaderNodeBump"); bmp.inputs["Strength"].default_value = bump
    nt.links.new(grain.outputs["Fac"], bmp.inputs["Height"])
    nt.links.new(bmp.outputs["Normal"], bsdf.inputs["Normal"])
    return m

PAPER = gouache("paper", "#e6dccb", rough=0.95, var=0.03, bump=0.12, scale=1.2)
CARD = gouache("card", "#f6f1e8", rough=0.95, var=0.02, bump=0.1)
BLUSH = gouache("blush", "#efcfc8", var=0.05)
CLAY = gouache("clay", "#b4553a", var=0.12)
DENIM = gouache("denim", "#263f6e", var=0.12)
OCHRE = gouache("ochre", "#c98a2e", var=0.14, scale=2.5)
SAGE = gouache("sage", "#5f8360", var=0.12, scale=2.5)
ROSE = gouache("rose", "#b8326c", var=0.10, bump=0.05)
EDGE = gouache("edge", "#e07a3c", var=0.06)

def link(obj, mat):
    obj.data.materials.clear(); obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj) if obj.name not in bpy.context.collection.objects else None
    return obj

# ── table / wall ──────────────────────────────────────────────────────────────
bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
link(bpy.context.object, PAPER)

def card(w, h, loc, rz, lift=0.0, mat=CARD, t=0.025):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.object
    o.scale = (w, h, t)
    o.rotation_euler = (math.radians(lift), 0, math.radians(rz))
    bpy.ops.object.transform_apply(scale=True)
    bev = o.modifiers.new("b", "BEVEL"); bev.width = 0.006; bev.segments = 2
    return link(o, mat)

card(3.4, 4.4, (0.9, 0.7, 0.05), 7, lift=1.4)
card(2.6, 3.0, (3.6, -0.9, 0.03), -5, mat=BLUSH)
card(1.6, 2.1, (-1.9, -1.5, 0.02), -14, lift=-0.8)

# ── tubes: hand-drawn paths, jittered so they never look plotted ───────────────
def tube(points, radius, mat, cap_mat=None):
    cu = bpy.data.curves.new("tube", "CURVE"); cu.dimensions = "3D"
    cu.bevel_depth = radius; cu.bevel_resolution = 10; cu.use_fill_caps = True
    sp = cu.splines.new("BEZIER"); sp.bezier_points.add(len(points) - 1)
    for bp, p in zip(sp.bezier_points, points):
        j = Vector((random.uniform(-.06, .06), random.uniform(-.06, .06), 0))
        bp.co = Vector(p) + j
        bp.handle_left_type = bp.handle_right_type = "AUTO"
    # gentle taper, like a brush pressure change
    for i, bp in enumerate(sp.bezier_points):
        bp.radius = 0.85 + 0.3 * math.sin(math.pi * i / max(1, len(points) - 1))
    o = bpy.data.objects.new("tube", cu)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(mat)
    # rounded ends: a sphere at each tip, sized to the tapered radius there
    for bp in (sp.bezier_points[0], sp.bezier_points[-1]):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=radius * bp.radius, location=bp.co, segments=48, ring_count=24)
        bpy.ops.object.shade_smooth(); link(bpy.context.object, mat)
    if cap_mat:
        for p in (points[0], points[-1]):
            bpy.ops.mesh.primitive_uv_sphere_add(radius=radius * 1.25, location=p, segments=48, ring_count=24)
            s = bpy.context.object; s.scale = (1, 1, 0.55)
            bpy.ops.object.shade_smooth(); link(s, cap_mat)
    return o

tube([(0.0, -2.0, 0.32), (0.4, 0.8, 0.32), (1.9, 2.1, 0.36), (3.1, 0.6, 0.34), (2.1, -0.6, 0.75), (3.0, -1.9, 0.36), (4.6, -2.2, 0.32)], 0.30, CLAY)
tube([(3.5, 2.6, 0.3), (4.7, 1.2, 0.3), (3.9, -0.1, 1.05), (5.6, -1.0, 0.3)], 0.26, DENIM)

# ── spheres with a slightly squashed, hand-made feel ───────────────────────────
def pebble(r, loc, mat, squash=0.92):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(loc[0], loc[1], r * squash), segments=64, ring_count=32)
    o = bpy.context.object; o.scale = (1.0, 0.97, squash)
    d = o.modifiers.new("d", "DISPLACE")
    tx = bpy.data.textures.new("pt", "CLOUDS"); tx.noise_scale = 0.6
    d.texture = tx; d.strength = r * 0.04
    bpy.ops.object.shade_smooth()
    return link(o, mat)

pebble(0.78, (-0.6, 1.6), OCHRE)
pebble(0.46, (5.3, 1.7), SAGE)
pebble(0.24, (1.3, -2.5), ROSE)
pebble(0.16, (-1.7, 0.2), DENIM)

# ── hand-cut paper blades (scissor-cut: irregular outline, orange cut edge) ────
def blade(length, width, loc, rz, tilt=(0, 0), z=0.04):
    bm = bmesh.new()
    n = 28
    pts = []
    for i in range(n):
        t = i / (n - 1)
        # leaf outline: pointed both ends, fuller toward the front like a stroke
        w = width * math.sin(math.pi * t) ** 0.8 * (1.1 - 0.35 * t)
        wob = noise.noise(Vector((t * 3 + loc[0], loc[1], 0))) * width * 0.18
        pts.append((length * (t - 0.5), w + wob))
    outline = pts + [(x, -y * random.uniform(0.75, 0.95)) for x, y in reversed(pts[1:-1])]
    verts = [bm.verts.new((x, y, 0)) for x, y in outline]
    f = bm.faces.new(verts)
    ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    for v in [e for e in ext["geom"] if isinstance(e, bmesh.types.BMVert)]:
        v.co.z += 0.008
    me = bpy.data.meshes.new("blade"); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new("blade", me)
    bpy.context.collection.objects.link(o)
    o.location = (loc[0], loc[1], z)
    o.rotation_euler = (math.radians(tilt[0]), math.radians(tilt[1]), math.radians(rz))
    # bend slightly so it lifts off the paper
    bend = o.modifiers.new("bend", "SIMPLE_DEFORM"); bend.deform_method = "BEND"; bend.angle = math.radians(random.uniform(-9, 9)); bend.deform_axis = "Y"
    o.data.materials.append(ROSE)
    o.data.materials.append(EDGE)
    # side faces get the orange cut-edge material
    for p in o.data.polygons:
        if abs(p.normal.z) < 0.5: p.material_index = 1
    return o

flight = [(-3.7, 2.7), (-2.6, 2.4), (-1.6, 2.1), (-3.0, 1.35), (-1.9, 0.9), (-0.8, 0.35), (-2.4, -0.1)]
for i, (x, y) in enumerate(flight):
    L = random.uniform(1.1, 1.8)
    blade(L, L * random.uniform(0.07, 0.10), (x, y), rz=random.uniform(-38, -18), tilt=(random.uniform(-6, 6), random.uniform(-4, 4)), z=0.04 + random.uniform(0, 0.25))

# ── light, world, camera ──────────────────────────────────────────────────────
bpy.ops.object.light_add(type="AREA", location=(-10, -2, 6.5))
key = bpy.context.object; key.data.shape = "RECTANGLE"; key.data.size = 7; key.data.size_y = 4
key.data.energy = 4200; key.data.color = (1.0, 0.95, 0.88)
key.rotation_euler = (Vector((0.8, 0, 0)) - key.location).to_track_quat("-Z", "Y").to_euler()

bpy.ops.object.light_add(type="AREA", location=(8, 5, 6))
fill = bpy.context.object; fill.data.size = 8; fill.data.energy = 900; fill.data.color = (0.9, 0.93, 1.0)
fill.rotation_euler = (Vector((1.5, 0, 0)) - fill.location).to_track_quat("-Z", "Y").to_euler()

world = bpy.data.worlds.new("w"); scene.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = hexc("#efe7da")
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.35

bpy.ops.object.camera_add(location=(1.0, -9.5, 10.5))
cam = bpy.context.object; scene.camera = cam
cam.data.lens = 50
cam.rotation_euler = (Vector((0.9, 0.2, 0)) - cam.location).to_track_quat("-Z", "Y").to_euler()
cam.data.dof.use_dof = True
cam.data.dof.focus_distance = (Vector((1.5, 0.2, 0.3)) - cam.location).length
cam.data.dof.aperture_fstop = 5.6

# ── render ────────────────────────────────────────────────────────────────────
scene.render.engine = "CYCLES"
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"; prefs.get_devices()
    for d in prefs.devices: d.use = True
    scene.cycles.device = "GPU"
except Exception as e:
    print("GPU unavailable:", e)
scene.cycles.samples = 48 if PREVIEW else 384
scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = W, H
scene.render.resolution_percentage = 35 if PREVIEW else 100
try:
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
except TypeError:
    pass
scene.view_settings.exposure = -0.25
scene.render.image_settings.file_format = "PNG"
scene.render.filepath = OUT
bpy.ops.render.render(write_still=True)
print("WROTE", OUT)
