"""The competition athlete, rebuilt on MakeHuman's CC0 anatomy (assets/source/makehuman).

  blender --background --python games/ice-run-godot/tools/build_athlete.py
  blender --background --python games/ice-run-godot/tools/build_athlete.py -- --rival=ansa

With --rival=<id> it builds one of the career's rivals (game/rivals.ts) instead, on
the same rig and the same material names, so the game dresses and poses them as it
does the athlete: their own build, height, skin and hair, from RIVALS below, to
assets/generated/skater-rival-<id>.glb. Their costumes' colours are game data
(game/cast.ts), not baked here. Without the flag nothing changes.

Builds to the same bone names as tools/build_skater.py, with one difference that
matters: L bones rest on the anatomical left, so a pose never drags skin across
the body. The dress, boots and sleeves are cut from the body's own surface."""
import bpy, bmesh, math, random, sys
from pathlib import Path
from mathutils import Vector, Matrix
from mathutils.kdtree import KDTree
from mathutils.bvhtree import BVHTree
ROOT=Path(__file__).resolve().parents[1]
MH=ROOT/'assets/source/makehuman'
OUT=ROOT/'assets/generated'
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
# The career's rivals (owner, 2026-11-11: "the five rivals"). AUTHORED looks: shape targets
# and their weights, a height in metres, the skin and hair from the CC0 pack (assets/source/makehuman/README.md).
RIVALS={
 # Two years younger and afraid of nothing: the smallest, slight, platinum ponytail.
 'ansa':{'targets':[('caucasian-female-young',1),('universal-female-young-minmuscle-minweight',.55),('female-young-averagemuscle-averageweight-idealproportions',.3)],'height':1.50,
  'skin':'young_lightskinned_female_diffuse2.png','hair':'ponytail01','hair_png':'ponytail01_platinum.png','seed':20261111},
 # The rinkmate in the far corner: average build, a black braid.
 'katya':{'targets':[('asian-female-young',1),('universal-female-young-averagemuscle-minweight',.45),('universal-female-young-maxmuscle-minweight',.2),('female-young-averagemuscle-averageweight-idealproportions',.5)],'height':1.57,
  'skin':'young_lightskinned_female_diffuse3.png','hair':'braid01','hair_png':'braid01_diffuse_black.png','seed':20261112},
 # The metronome: compact and strong, a close natural crop.
 'noor':{'targets':[('african-female-young',1),('universal-female-young-maxmuscle-averageweight',.45),('universal-female-young-averagemuscle-minweight',.3)],'height':1.58,
  'skin':'young_darkskinned_female_diffuse.png','hair':'afro01','hair_png':'afro_diffuse.png','seed':20261113},
 # The name the whole sport is saying: long lines, a gold ponytail.
 'remi':{'targets':[('caucasian-female-young',1),('universal-female-young-averagemuscle-minweight',.5),('universal-female-young-maxmuscle-minweight',.3),('female-young-averagemuscle-averageweight-idealproportions',.6)],'height':1.65,
  'skin':'young_lightskinned_female_diffuse.png','hair':'ponytail01','hair_png':'ponytail01_gold.png','seed':20261114},
 # The national champion: the tallest and the most muscle, cropped hair.
 'teodora':{'targets':[('african-female-young',.6),('caucasian-female-young',.4),('universal-female-young-maxmuscle-averageweight',.55),('universal-female-young-averagemuscle-minweight',.3)],'height':1.68,
  'skin':'young_darkskinned_female_diffuse.png','hair':'short04','hair_png':'short04_Brown.png','seed':20261115},
 # The acrobats' youngest (built 2026-12-02; the owner left Lio's part to Claude: she skates in this
 # women's field): compact and the most spring in the field, lean muscle, a ponytail tied back for the air.
 # The black paint: tinted by her costume's espresso (game/cast.ts) it reads dark brown; the Brown paint's
 # orange tips read auburn, Remi's colour, on the studio renders.
 'lio':{'targets':[('caucasian-female-young',.6),('asian-female-young',.4),('universal-female-young-maxmuscle-minweight',.5),('universal-female-young-averagemuscle-averageweight',.25),('female-young-averagemuscle-averageweight-idealproportions',.35)],'height':1.55,
  'skin':'young_lightskinned_female_diffuse2.png','hair':'ponytail01','hair_png':'ponytail01_black.png','seed':20261202},
 # The world champion (career season three): the tallest of the field, long and lean, a copper ponytail.
 # The Brown paint's orange tips, wrong for Lio, are right here.
 'signe':{'targets':[('caucasian-female-young',1),('universal-female-young-averagemuscle-minweight',.6),('universal-female-young-maxmuscle-minweight',.35),('female-young-averagemuscle-averageweight-idealproportions',.45)],'height':1.70,
  'skin':'young_lightskinned_female_diffuse3.png','hair':'ponytail01','hair_png':'ponytail01_Brown.png','seed':20261231},
}
# Create-a-skater's builds (game/backstories.ts BUILDS; owner, 2026-11-14: "build more character
# models"): the athlete's skin, hair and height, only the body's shape changed. Athletic is the
# athlete herself. AUTHORED shape weights, judged on the studio renders (render_cast.py).
BUILD_LOOKS={
 # Little to carry into the air: narrow, long-limbed, the least muscle.
 'light':{'targets':[('caucasian-female-young',1),('universal-female-young-minmuscle-minweight',.6),('universal-female-young-averagemuscle-minweight',.25),('female-young-averagemuscle-averageweight-idealproportions',.5)],
  'skin':'young_lightskinned_female_diffuse.png','hair':'ponytail01','hair_png':'ponytail01_diffuse.png','seed':20261116},
 # The same legs lift more kilograms: the most muscle, a fuller frame.
 'strong':{'targets':[('caucasian-female-young',1),('universal-female-young-maxmuscle-averageweight',.6),('universal-female-young-averagemuscle-averageweight',.3),('female-young-averagemuscle-averageweight-idealproportions',.5)],
  'skin':'young_lightskinned_female_diffuse.png','hair':'ponytail01','hair_png':'ponytail01_diffuse.png','seed':20261117},
}
# The pairs partner (2026-12-02; the owner: "graphic animations renders models and other cosmetic
# next"): a man, where everyone above is a woman, so main.gd's partner no longer skates in the Black
# Berserker stand-in (docs/session-review-2026-09-28-pairs.md: "Partner model (Berserker glb) ...
# unverified"). CC0 male targets, skin and hair beside the rest (assets/source/makehuman/README.md).
# AUTHORED: a pairs man's build, taller and stronger than the women, close-cropped hair. His clothes
# are cut from the body like the dress (MENSWEAR below): a shirt with a high collar and full sleeves,
# trousers to the boots, a belt, black boots; no skirt and no skirt bones (skater.gd swings only the
# Skirt bones a model has).
PARTNER_LOOK={'targets':[('caucasian-male-young',1),('universal-male-young-maxmuscle-averageweight',.45),('universal-male-young-maxmuscle-minweight',.25),('male-young-averagemuscle-averageweight-idealproportions',.5)],'height':1.80,
 'skin':'young_lightskinned_male_diffuse.png','hair':'short02','hair_png':'short02_diffuse.png','seed':20261203,'sex':'male'}
# Coach Mara Ellison (game/story.ts COACH, 2026-12-03): seated beside the skater on the kiss-and-cry
# bench (scripts/kiss_cry.gd). Built from the CC0 female MakeHuman sources already in the repo:
# tailored rink-side navy-slate jacket and dark trousers (neither a costume slot in skater.gd, so she
# keeps her own clothes), black leather ankle boots with flat soles (no blades or stanchions), no skirt
# or crystals, cropped brown hair. Rebuilding any skater leaves their GLB byte-identical.
COACH_LOOK={'targets':[('caucasian-female-young',1),('universal-female-young-averagemuscle-averageweight',.5),('female-young-averagemuscle-averageweight-idealproportions',.45)],'height':1.66,
 'skin':'young_lightskinned_female_diffuse3.png','hair':'short04','hair_png':'short04_Brown.png','seed':20261204,'sex':'female'}
ARGS=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
RIVAL=next((a.split('=',1)[1] for a in ARGS if a.startswith('--rival=')),None)
BUILD=next((a.split('=',1)[1] for a in ARGS if a.startswith('--build=')),None)
PARTNER='--partner' in ARGS
COACH='--coach' in ARGS
LOOK=COACH_LOOK if COACH else PARTNER_LOOK if PARTNER else RIVALS[RIVAL] if RIVAL else BUILD_LOOKS[BUILD] if BUILD else None
NAME='coach-mara' if COACH else 'skater-partner' if PARTNER else f'skater-rival-{RIVAL}' if RIVAL else f'skater-build-{BUILD}' if BUILD else 'skater-athlete'
MENSWEAR=bool(LOOK and LOOK.get('sex')=='male')
TAILORED=MENSWEAR or COACH
SEX='male' if MENSWEAR else 'female'
random.seed(LOOK['seed'] if LOOK else 20261101)

# ---- MakeHuman data ----
def read_obj(path):
 verts,uvs,faces,groups=[],[],[],{}
 group=None
 for line in open(path):
  if line.startswith('v '):verts.append(Vector(map(float,line.split()[1:4])))
  elif line.startswith('vt '):uvs.append(tuple(map(float,line.split()[1:3])))
  elif line.startswith('g '):group=line.split()[1]
  elif line.startswith('f '):
   corners=[tuple(int(x)-1 if x else -1 for x in (p.split('/')+[''])[:2]) for p in line.split()[1:]]
   faces.append(corners)
   if group:groups.setdefault(group,[]).append(len(faces)-1)
 return verts,uvs,faces,groups
base,base_uv,base_faces,base_groups=read_obj(MH/'base.obj')
# A lean young athlete: part way from average to low body fat, some extra muscle.
ATHLETE_TARGETS=[('caucasian-female-young',1),('universal-female-young-averagemuscle-averageweight',.4),('universal-female-young-averagemuscle-minweight',.35),('universal-female-young-maxmuscle-minweight',.25),('female-young-averagemuscle-averageweight-idealproportions',.5)]
def read_target(name):
 out={}
 for line in open(MH/(name+'.target')):
  if line[0]=='#' or not line.strip():continue
  p=line.split();out[int(p[0])]=Vector(map(float,p[1:4]))
 return out
for name,weight in (LOOK['targets'] if LOOK else ATHLETE_TARGETS):
 for i,d in read_target(name).items():base[i]=base[i]+d*weight
# A rival's height is stated in metres, crown to sole, without the boot: shape targets move it
# too, so it is measured with them applied and the height target's weight solved for it (a
# target is linear in its weight). Negative weights run toward the short target.
def stature(verts):
 ids={i for f in base_groups['body'] for i,_ in base_faces[f]}
 ys=[verts[i].y for i in ids];return (max(ys)-min(ys))*.1
if LOOK and 'height' in LOOK:
 have=stature(base)
 tall=read_target(f'{SEX}-young-averagemuscle-averageweight-maxheight');short=read_target(f'{SEX}-young-averagemuscle-averageweight-minheight')
 grown=list(base)
 for i,d in (tall if LOOK['height']>have else short).items():grown[i]=grown[i]+d
 w=min(1,(LOOK['height']-have)/(stature(grown)-have))
 for i,d in (tall if LOOK['height']>have else short).items():base[i]=base[i]+d*w
 print('RIVAL %s: %.3f m before the height target, weight %.3f %s, %.3f m after'%(RIVAL or NAME,have,w,'tall' if LOOK['height']>have else 'short',stature(base)))
SOLE=.018 if COACH else .055 # flat rink-side boot sole for the coach; steel and stanchions under a skater's boot
sole_mh=min(base[i].y for f in base_groups['body'] for i,_ in base_faces[f])
def to_body(v):return Vector((v.x*.1,-v.z*.1,(v.y-sole_mh)*.1+SOLE))
def joint(name):
 ids={i for f in base_groups['joint-'+name] for i,_ in base_faces[f]}
 return to_body(sum((base[i] for i in ids),Vector())/len(ids))
def make_mesh(name,verts,uvs,faces,mat):
 used={}
 out_v=[];out_f=[];out_uv=[]
 for f in faces:
  face=[]
  for i,t in f:
   if i not in used:used[i]=len(out_v);out_v.append(verts[i])
   face.append(used[i]);out_uv.append(uvs[t] if t>=0 else (0,0))
  out_f.append(face)
 mesh=bpy.data.meshes.new(name);mesh.from_pydata(out_v,[],out_f);mesh.update()
 layer=mesh.uv_layers.new(name='UVMap')
 for loop,uv in zip(layer.data,out_uv):loop.uv=uv
 for poly in mesh.polygons:poly.use_smooth=True
 mesh.materials.append(mat)
 obj=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(obj)
 return obj,used
def fit_proxy(stem,mat,bone,keep_face=None):
 """Places a CC0 proxy on the shaped body the way a .mhclo says to."""
 p_verts,p_uv,p_faces,_=read_obj(MH/(stem+'.obj'))
 lines=open(MH/(stem+'.mhclo')).read().split('\n')
 scale=[1,1,1];rows=[];reading=False
 for l in lines:
  t=l.split()
  if not t or t[0]=='#':continue
  if t[0] in('x_scale','y_scale','z_scale'):
   k='xyz'.index(t[0][0]);scale[k]=abs(base[int(t[1])][k]-base[int(t[2])][k])/float(t[3])
  elif t[0]=='verts':reading=True
  elif reading and t[0] in('delete_verts',):reading=False
  elif reading and t[0].lstrip('-').replace('.','').isdigit():
   rows.append([float(x) for x in t])
 placed=[]
 for n in rows[:len(p_verts)]:
  if len(n)>=9:
   q=base[int(n[0])]*n[3]+base[int(n[1])]*n[4]+base[int(n[2])]*n[5]+Vector((n[6]*scale[0],n[7]*scale[1],n[8]*scale[2]))
  else:q=base[int(n[0])]
  placed.append(to_body(q))
 if keep_face:p_faces=[f for f in p_faces if keep_face([p_uv[t] for _,t in f])]
 obj,_=make_mesh(stem,placed,p_uv,p_faces,mat)
 obj.vertex_groups.new(name=bone).add(list(range(len(obj.data.vertices))),1,'REPLACE')
 return obj

# ---- materials; the names are skater.gd's costume slots ----
def material(name,color,metal=0,rough=.5,image=None,alpha=False):
 m=bpy.data.materials.new(name);m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF')
 p.inputs['Base Color'].default_value=(*color,1);p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough
 if image:
  t=m.node_tree.nodes.new('ShaderNodeTexImage');t.image=bpy.data.images.load(str(MH/image))
  m.node_tree.links.new(t.outputs['Color'],p.inputs['Base Color'])
  if alpha:m.node_tree.links.new(t.outputs['Alpha'],p.inputs['Alpha'])
 return m
SKIN=LOOK['skin'] if LOOK else 'young_lightskinned_female_diffuse.png'
skin=material('Warm porcelain',(1,1,1),0,.46,SKIN)
# Tailored legs (partner and coach) are trousers in their own cloth: not a costume slot (skater.gd).
# The coach's rink jacket is also its own material, so she stays in coaching attire on the bench.
tights=material('Trouser wool',(.016,.017,.022),0,.62) if TAILORED else material('Skin-tone tights',(1,1,1),0,.56,SKIN)
bodice=material('Coach jacket',(.03,.048,.072),0,.68) if COACH else material('Midnight plum satin',(.02,.032,.065),.05,.55) if MENSWEAR else material('Midnight plum satin',(.025,.09,.14),.12,.3)
skirt_mat=material('Flowing skirt satin',(.025,.09,.14),.12,.3)
# The sheer overskirt (skater.gd draws it with shaders/chiffon.gdshader); half see-through here,
# so a client that takes the GLB's own materials blends it too.
chiffon=material('Chiffon overskirt',(.025,.09,.14),0,.5)
chiffon.node_tree.nodes.get('Principled BSDF').inputs['Alpha'].default_value=.5
chiffon.surface_render_method='BLENDED'
sleeve=material('Illusion sleeve',(.31,.23,.23),0,.53)
hair=material('Espresso hair',(1,1,1),0,.42,LOOK['hair_png'] if LOOK else 'ponytail01_diffuse.png',True)
crystal=material('Champagne crystals',(.85,.72,.48),.75,.18)
leather=material('Black leather boots',(.022,.022,.025),0,.3) if TAILORED else material('Ivory leather boots',(.90,.88,.82),0,.27)
lace_mat=material('Boot laces',(.03,.03,.03) if TAILORED else (.72,.72,.70),0,.7)
sole_mat=material('Stacked leather heel',(.21,.16,.12),0,.6)
steel=material('Polished steel',(.62,.68,.72),.95,.14)
eye=material('Eyes',(1,1,1),0,.1,'brown.png')
brow=material('Brow',(1,1,1),0,.7,'eyebrow001.png',True)
lash=material('Lashes',(1,1,1),0,.6,'eyelashes02.png',True)

# ---- the rig: skater.gd's bone names, on the shaped body's own joints ----
ankle_z=joint('l-ankle').z
hip_l=joint('l-upper-leg');knee_l=joint('l-knee');ankle_l=joint('l-ankle')
shoulder_l=joint('l-shoulder');elbow_l=joint('l-elbow');wrist_l=joint('l-hand')
pelvis=Vector((0,0,hip_l.z))
waist=joint('spine-3');neck=joint('neck');crown=joint('head-2') if 'joint-head-2' in base_groups else joint('head')
top_of_head=max(to_body(base[i]).z for f in base_groups['body'] for i,_ in base_faces[f])
mirror=lambda v:Vector((-v.x,v.y,v.z))
bpy.ops.object.armature_add(enter_editmode=True)
rig=bpy.context.object;rig.name='SkaterRig';arm=rig.data;arm.name='EdgeworkSkeleton';arm.edit_bones.remove(arm.edit_bones[0])
def bone(name,head,tail,parent=None):
 b=arm.edit_bones.new(name);b.head=head;b.tail=tail
 if parent:b.parent=arm.edit_bones[parent]
 return b
bone('Hips',pelvis,Vector((0,waist.y,waist.z)))
bone('Spine',Vector((0,waist.y,waist.z)),Vector((0,neck.y,neck.z)),'Hips')
bone('Head',Vector((0,neck.y,neck.z)),Vector((0,neck.y,top_of_head)),'Spine')
for side,flip in (('L',lambda v:v),('R',mirror)):
 toe=flip(Vector((joint('l-foot-2').x,joint('l-foot-2').y-.03,ankle_z-.045)))
 bone('Thigh'+side,flip(hip_l),flip(knee_l),'Hips')
 bone('Shin'+side,flip(knee_l),flip(ankle_l),'Thigh'+side)
 bone('Foot'+side,flip(ankle_l),toe,'Shin'+side)
 bone('Arm'+side,flip(shoulder_l),flip(elbow_l),'Spine')
 bone('Forearm'+side,flip(elbow_l),flip(wrist_l),'Arm'+side)
 hand_tip=flip(wrist_l+(wrist_l-elbow_l).normalized()*.16)
 bone('Hand'+side,flip(wrist_l),hand_tip,'Forearm'+side)
bpy.ops.object.mode_set(mode='OBJECT')

# ---- the body ----
body,body_map=make_mesh('Athlete',[to_body(v) for v in base],base_uv,[base_faces[f] for f in base_groups['body']],skin)
bpy.ops.object.select_all(action='DESELECT')
body.select_set(True);rig.select_set(True);bpy.context.view_layer.objects.active=rig
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
def segment_distance(p,a,b):
 ab=b-a;t=max(0,min(1,(p-a).dot(ab)/ab.length_squared));return (a+ab*t-p).length
segments=[(b.name,b.head_local.copy(),b.tail_local.copy()) for b in arm.bones]
unweighted=0
for v in body.data.vertices:
 if not v.groups or sum(g.weight for g in v.groups)<1e-4:
  unweighted+=1
  name=min(segments,key=lambda s:segment_distance(v.co,s[1],s[2]))[0]
  group=body.vertex_groups.get(name) or body.vertex_groups.new(name=name)
  group.add([v.index],1,'REPLACE')
print('ATHLETE: %d verts, %d needed nearest-bone weights'%(len(body.data.vertices),unweighted))
names={g.index:g.name for g in body.vertex_groups}
def weight(v,*bones):
 return sum(g.weight for g in v.groups if names[g.group] in bones)
for poly in body.data.polygons:
 pass

def carve(source,name,keep,offset,mat,smooth=0,edge=None,tuck=None):
 """A garment: the body's faces chosen by keep(), lifted off the skin by offset."""
 mesh=source.data.copy();obj=source.copy();obj.data=mesh;obj.name=name
 bpy.context.collection.objects.link(obj)
 mesh.materials.clear();mesh.materials.append(mat)
 bm=bmesh.new();bm.from_mesh(mesh);bm.faces.ensure_lookup_table();bm.verts.ensure_lookup_table()
 doomed=[f for f in bm.faces if not keep(f)]
 bmesh.ops.delete(bm,geom=doomed,context='FACES')
 loose=[v for v in bm.verts if not v.link_faces]
 bmesh.ops.delete(bm,geom=loose,context='VERTS')
 bm.normal_update()
 if smooth:
  for _ in range(smooth):bmesh.ops.smooth_vert(bm,verts=list(bm.verts),factor=.5,use_axis_x=True,use_axis_y=True,use_axis_z=True)
  bm.normal_update()
 if edge:
  for v in bm.verts:
   if v.is_boundary:edge(v)
  # Then along the edge itself: what the line did not catch still steps up and down.
  rim=[v for v in bm.verts if v.is_boundary and v.co.z>waist.z]
  for _ in range(6):
   moved={}
   for v in rim:
    near=[e.other_vert(v).co for e in v.link_edges if e.is_boundary]
    if len(near)==2:moved[v]=v.co*.5+(near[0]+near[1])*.25
   for v,co in moved.items():v.co=co
  # Laying the edge on its line can lift it off the body or sink it in: back onto the skin.
  skin=BVHTree.FromPolygons([v.co.copy() for v in source.data.vertices],[tuple(p.vertices) for p in source.data.polygons])
  # What stands past the edge once it has moved would fold up as a tab; it comes in too.
  inside=[v for v in bm.verts if not v.is_boundary and tuck and tuck(v)]
  for v in rim+inside:
   on_skin=skin.find_nearest(v.co)[0]
   if on_skin is not None:v.co=on_skin
  bm.normal_update()
 for v in bm.verts:v.co+=v.normal*offset
 bm.to_mesh(mesh);bm.free();mesh.update()
 return obj
deform=body.data.vertices
def face_mean(f,*bones):
 return sum(weight(deform[v.index],*bones) for v in f.verts)/len(f.verts)
def centre(f):return f.calc_center_median()
waist_z=waist.z-.015
collar_z=neck.z-.035
# The armhole, cut on a clean line above the armpit; below it the arm's own weights decide.
armpit_z=shoulder_l.z-.075
armhole_x=shoulder_l.x-.03
# Menswear: the shirt ends at the belt, where the skirt would begin (skirt_top below).
SHIRT_HEM=hip_l.z+.085
def near_wrist(co):return min((co-wrist_l).length,(co-mirror(wrist_l)).length)<.16
# A sweetheart front and a low scooped back: skaters' necklines.
def neckline(x,y):
 # Tailored top (partner shirt or coach jacket): a high collar, a shallow V in front, close round the back.
 # Past the side of the neck (0.31 of the shoulder joint's reach: 6.5 cm on the partner, 5 on the coach) it
 # climbs away, 2 cm for every 1 cm out, so the cloth covers the top of the shoulder: the shoulder rises
 # above collar height there (1.6 cm at 10 cm out on the partner), and a flat line left a wedge of bare
 # skin at each corner of the collar with the skin's ragged edge showing (the collar sliver).
 if TAILORED:return collar_z-(.05-.035*min(1,abs(x)/.07) if y<0 else .015)+2*max(0,abs(x)-.31*shoulder_l.x)
 # Never far above the armpit where it meets the armhole, or the corner stands up as a peak.
 if y<0:line=collar_z-.075-.05*(1-min(1,abs(x)/.11)**2)
 else:line=collar_z-.16+.09*min(1,abs(x)/.16)
 near_arm=max(0,min(1,(abs(x)-(armhole_x-.05))/.05))
 return line+(min(line,armpit_z+.006)-line)*near_arm
# Where the leotard meets the leg, seen when a spin lifts the skirt.
def leg_line(x):return SHIRT_HEM if TAILORED else hip_l.z-.06-.03*min(1,abs(x)/.13)
def is_bodice(f):
 c=centre(f)
 # A tailored jacket/shirt has no armhole: it covers the shoulder down to where the arm's own weights take over.
 if not TAILORED and c.z>armpit_z and abs(c.x)>armhole_x:return False
 if face_mean(f,'ArmL','ArmR','ForearmL','ForearmR','HandL','HandR')>.5 or face_mean(f,'Head')>.25:return False
 if c.z<leg_line(c.x):return False
 return c.z<neckline(c.x,c.y)
def clean_neckline(v):
 # The mesh's own rows cut a sawtooth; the boundary is laid onto the line itself.
 if TAILORED:
  # The collar and the hem; the sleeves are the same cloth, and their cuffs stay where they are.
  if near_wrist(v.co):return
  if abs(v.co.x)<.16 and v.co.z>waist.z+.1:v.co.z=neckline(v.co.x,v.co.y)
  elif v.co.z<SHIRT_HEM+.04:v.co.z=SHIRT_HEM
  return
 if v.co.z>armpit_z-.01 and abs(v.co.x)>armhole_x-.022:v.co.x=math.copysign(armhole_x,v.co.x)
 elif abs(v.co.x)<armhole_x and v.co.z>waist.z+.05:v.co.z=neckline(v.co.x,v.co.y)
 elif v.co.z<hip_l.z:v.co.z=leg_line(v.co.x)
def tuck_neckline(v):
 if TAILORED:
  if abs(v.co.x)>=.16 or v.co.z<waist.z+.1 or near_wrist(v.co) or v.co.z<=neckline(v.co.x,v.co.y)-.001:return False
  v.co.z=neckline(v.co.x,v.co.y)-.001;return True
 if v.co.z<armpit_z-.01 and v.co.z<waist.z+.05:return False
 moved=False
 if v.co.z>armpit_z-.01 and abs(v.co.x)>armhole_x:
  v.co.x=math.copysign(armhole_x-.001,v.co.x);moved=True
 if v.co.z>neckline(v.co.x,v.co.y)-.001:
  v.co.z=neckline(v.co.x,v.co.y)-.001;moved=True
 return moved
# The sleeve starts on a clean line round the top of the arm and ends at the wrist.
def clean_sleeve(v):
 side=shoulder_l if v.co.x>0 else mirror(shoulder_l)
 end=elbow_l if v.co.x>0 else mirror(elbow_l)
 along=(end-side).normalized()
 t=(v.co-side).dot(along)
 if t<.07:v.co+=along*(.03-t)
def is_sleeve(f):
 # Starts just down the arm, on a line round it, not on the shoulder or the chest.
 c=centre(f)
 side,end=(shoulder_l,elbow_l) if c.x>0 else (mirror(shoulder_l),mirror(elbow_l))
 # A tailored sleeve is set in at the shoulder, and reaches a little under the bodice so no seam shows.
 if TAILORED:return face_mean(f,'ArmL','ArmR','ForearmL','ForearmR')>.35 and face_mean(f,'HandL','HandR')<.4
 if (c-side).dot((end-side).normalized())<.03:return False
 return face_mean(f,'ArmL','ArmR','ForearmL','ForearmR')>.5 and face_mean(f,'HandL','HandR')<.4
boot_top=ankle_z+.125
def is_boot(f):return centre(f).z<boot_top
# Tailored top: the shirt/jacket and its sleeves are one cloth, so no seam runs round the shoulder.
dress=carve(body,'Bodice',(lambda f:is_bodice(f) or is_sleeve(f)) if TAILORED else is_bodice,.0035,bodice,edge=clean_neckline,tuck=tuck_neckline)
sheer=None if TAILORED else carve(body,'Sleeves',is_sleeve,.0022,sleeve,edge=clean_sleeve)
boots=carve(body,'Boots',is_boot,.0075,leather,smooth=14)
# Tailored trousers: the legs' and seat's own faces, smoothed like the boots so they hang as cloth, not paint.
# They fall over the boot (the cosmetic list, 2026-12-02: "trousers over the boot"), as men's skating
# trousers and a coach's do: the leg's faces are kept down to a hem on a slant, resting on the instep in
# front and lower at the heel, and the steel-and-boot pass below lifts them clear of the boot's shaft.
TROUSER_HEM_FRONT,TROUSER_HEM_BACK=ankle_z+.012,ankle_z-.03
def foot_forward(x):
 side='L' if x>0 else 'R';ankle=ankle_l if x>0 else mirror(ankle_l)
 toe=arm.bones['Foot'+side].tail_local
 return ankle,Vector((toe.x-ankle.x,toe.y-ankle.y,0)).normalized()
def trouser_hem(p):
 ankle,fwd=foot_forward(p.x)
 d=Vector((p.x-ankle.x,p.y-ankle.y,0))
 cos=d.normalized().dot(fwd) if d.length>1e-6 else 0
 return TROUSER_HEM_BACK+(TROUSER_HEM_FRONT-TROUSER_HEM_BACK)*(1+cos)/2
def is_trouser(f):
 c=centre(f)
 low=c.z>trouser_hem(c) and face_mean(f,'FootL','FootR')<.5 if TAILORED else c.z>boot_top-.03
 return low and c.z<SHIRT_HEM+.01 and face_mean(f,'ArmL','ArmR','ForearmL','ForearmR','HandL','HandR')<.5
trousers=carve(body,'Trousers',is_trouser,.005,tights,smooth=8) if TAILORED else None
# ---- skin under the costume is gone; legs wear tights ----
bm=bmesh.new();bm.from_mesh(body.data);bm.faces.ensure_lookup_table()
body.data.materials.append(tights)
doomed=[]
for f in bm.faces:
 c=centre(f)
 if is_bodice(f) and c.z<neckline(c.x,c.y)-.012 and c.z>hip_l.z-.05:
  # Inset from the garment's edge, so no bare seam shows when it moves.
  doomed.append(f)
 elif c.z<boot_top-.02:doomed.append(f)
 # Tailored sleeves are opaque: the arm under them goes too, short of the wrist's edge.
 elif TAILORED and is_sleeve(f) and face_mean(f,'HandL','HandR')<.15:doomed.append(f)
 # And below the hem the trousers cover everything but the arms, the seat as well as the legs:
 # the skin under them goes, inset from the belt and the boots, and the inset wears the trousers' cloth.
 elif TAILORED:
  if c.z<SHIRT_HEM+.01 and face_mean(f,'ArmL','ArmR','ForearmL','ForearmR','HandL','HandR')<.5:
   if boot_top+.02<c.z<SHIRT_HEM-.02:doomed.append(f)
   else:f.material_index=1
 elif c.z<hip_l.z+.02 and face_mean(f,'ThighL','ThighR','ShinL','ShinR')>.5:f.material_index=1
bmesh.ops.delete(bm,geom=doomed,context='FACES')
bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
bm.to_mesh(body.data);bm.free();body.data.update()

# The source weights the seat to the thighs, so bending a knee swings it back through a
# skirt that hangs from the hips. Above the hip joint the body follows the pelvis.
def seat_follows_pelvis(obj):
 by_index={g.index:g.name for g in obj.vertex_groups}
 hips=obj.vertex_groups.get('Hips') or obj.vertex_groups.new(name='Hips')
 thighs=[obj.vertex_groups[n] for n in ('ThighL','ThighR') if n in obj.vertex_groups]
 for v in obj.data.vertices:
  share=max(0,min(1,(v.co.z-(hip_l.z-.075))/.06))
  if share<=0:continue
  moved=0
  for g in list(v.groups):
   if by_index[g.group] in ('ThighL','ThighR'):
    moved+=g.weight*share
    obj.vertex_groups[g.group].add([v.index],g.weight*(1-share),'REPLACE')
  if moved>0:hips.add([v.index],moved,'ADD')
for o in (body,dress,trousers):
 if o:seat_follows_pelvis(o)
def piping(obj,name,mat,wanted,thick=.0024):
 """A sewn edge: a fine cord along a garment's open boundary, which also covers the mesh's own stepped rows."""
 groups={g.index:g.name for g in obj.vertex_groups}
 mesh=obj.data
 count={}
 for poly in mesh.polygons:
  for e in poly.edge_keys:count[e]=count.get(e,0)+1
 v,f,w=[],[],[]
 weights=lambda i:{groups[g.group]:g.weight for g in mesh.vertices[i].groups}
 for (i,j),n in count.items():
  a,b=mesh.vertices[i].co,mesh.vertices[j].co
  if n!=1 or not wanted((a+b)/2):continue
  u=(b-a)
  if u.length<1e-5:continue
  u.normalize()
  n1=u.cross(Vector((0,0,1)) if abs(u.z)<.9 else Vector((1,0,0))).normalized()*thick
  n2=u.cross(n1).normalized()*thick
  first=len(v)
  for c,k in ((a,i),(b,j)):
   v.extend([c+n1,c+n2,c-n1,c-n2]);w.extend([weights(k)]*4)
  for q in range(4):
   p=(q+1)%4
   f.append((first+q,first+p,first+4+p,first+4+q))
 return own_mesh(name,v,f,mat,w) if v else None
def stream(obj):
 for poly in obj.data.polygons:poly.use_smooth=True
for o in (dress,sheer,body,trousers):
 if o:stream(o)
def own_mesh(name,verts,faces,mat,weights):
 mesh=bpy.data.meshes.new(name);mesh.from_pydata(verts,[],faces);mesh.update()
 for poly in mesh.polygons:poly.use_smooth=True
 mesh.materials.append(mat)
 obj=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(obj)
 for i,row in enumerate(weights):
  for b,w in row.items():
   if w<=0:continue
   (obj.vertex_groups.get(b) or obj.vertex_groups.new(name=b)).add([i],w,'REPLACE')
 return obj

# The sleeve has no cord: on a sheer sleeve it reads as a wire hoop round the shoulder.
# Tailored piping only round the collar: where the sleeve meets the torso a cord would read as a hoop too.
corded=(lambda c:abs(c.x)<.11 and c.z>waist.z+.1) if TAILORED else (lambda c:c.z>waist.z+.03)
seams=[o for o in (piping(dress,'Neckline cord',bodice,corded),) if o]
# The sheer fabric comes in gradually down the arm: at a constant density its top edge
# shows as a hard band on the shoulder. shaders/sheer.gdshader reads this second UV.
def fade_sleeve_in(obj):
 mesh=obj.data
 base=mesh.uv_layers[0].name
 fade=mesh.uv_layers.new(name='SleeveFade')
 mesh.uv_layers.active=mesh.uv_layers[base]
 for poly in mesh.polygons:
  for li in poly.loop_indices:
   p=mesh.vertices[mesh.loops[li].vertex_index].co
   side,end=(shoulder_l,elbow_l) if p.x>0 else (mirror(shoulder_l),mirror(elbow_l))
   t=(p-side).dot((end-side).normalized())
   fade.data[li].uv=(max(0,min(1,(t-.03)/.10)),0)
if not TAILORED:fade_sleeve_in(sheer)
# ---- skirt: it starts at the waist of this body and clears this body's hips ----
body_tree=[v.co.copy() for v in deform]
SEGS,ROWS=144,12
dress_surface=BVHTree.FromPolygons([v.co.copy() for v in dress.data.vertices],[tuple(p.vertices) for p in dress.data.polygons])
def radial_at(z,theta):
 """How far out the dress is at this height and bearing, looking in at it from outside."""
 d=Vector((math.cos(theta),math.sin(theta),0))
 hit=dress_surface.ray_cast(Vector((0,0,z))+d*.6,-d)[0]
 return (hit-Vector((0,0,z))).length if hit is not None else 0
def around_body(heights):
 """The body's outline, round the circle: smooth, and never inside the body."""
 rows=[max(radial_at(z,2*math.pi*s/SEGS) for z in heights) for s in range(SEGS)]
 known=[r for r in rows if r>0]
 rows=[r or sum(known)/len(known) for r in rows]
 def blurred(values):return [sum(values[(k+o)%SEGS] for o in range(-3,4))/7 for k in range(SEGS)]
 for _ in range(4):rows=[max(r,b) for r,b in zip(rows,blurred(rows))]
 return blurred(rows)
PANELS=16 # skater.gd swings these: Skirt00.. hang from the waist
hem_z=hip_l.z-.205
skirt_v,skirt_f,skirt_w=[],[],[]
skirt_top=hip_l.z+.085
waist_r=around_body([skirt_top-.004,skirt_top,skirt_top+.004])
# Slow, uneven drape rather than a repeating pleat.
drape=[(random.uniform(.003,.008),random.randint(3,9),random.uniform(0,6.28)) for _ in range(5)]
# Row by row, each no narrower than the one above, so nothing hangs in under the seat.
row_clear=[]
for j in range(ROWS+1):
 z=skirt_top+(hem_z-skirt_top)*j/ROWS
 # Tailored tops stop at the belt, so below it there is nothing to look in at; no skirt is built from these.
 row=around_body([z-.012,z,z+.012]) if z>=leg_line(0)-.03 and not TAILORED else row_clear[-1] if row_clear else waist_r
 row_clear.append([max(a,b) for a,b in zip(row,row_clear[-1])] if row_clear else row)
# Blurred between rows too: a sharp change in clearance creases the cloth across the hem.
for _ in range(3):
 row_clear=[[max(row_clear[j][s],(row_clear[max(0,j-1)][s]+row_clear[j][s]+row_clear[min(ROWS,j+1)][s])/3) for s in range(SEGS)] for j in range(ROWS+1)]
# Each panel flares just enough to clear the body at every row, and behind a little more,
# since a bent knee still moves the seat. Never less than the skirt's own flare. A row
# that only bulged around the seat would make a bustle, and the panels' straight bones
# could not carry one.
OUTER_FLARE=.11
SEAT_ROOM=.012
PANEL_CURVE=.55
def needed_flare(s):
 back=max(0,math.sin(2*math.pi*s/SEGS))
 top=waist_r[s]+.004
 return max([OUTER_FLARE]+[(row_clear[j][s]+.006+SEAT_ROOM*back-top)/(j/ROWS)**PANEL_CURVE for j in range(1,ROWS+1)])
panel_flare=[needed_flare(s) for s in range(SEGS)]
for _ in range(4):panel_flare=[max(panel_flare[k],sum(panel_flare[(k+o)%SEGS] for o in range(-3,4))/7) for k in range(SEGS)]
panel_flare=[sum(panel_flare[(k+o)%SEGS] for o in range(-3,4))/7 for k in range(SEGS)]
# Chiffon over a lining (the owner's reference photos, 2026-12-10), in place of knife pleats:
# the outer layer is a sheer, softly gathered overskirt whose hem falls in handkerchief points;
# the inner one an opaque lining, plain and 2.2 cm shorter, so its edge shows through the
# chiffon. Its own generator, seeded by the skater, so each hem differs and nothing drawn from
# `random` after it (the crystals) moves.
cut=random.Random(NAME)
GATHERS=[(cut.uniform(.003,.005),n,cut.uniform(0,6.28)) for n in (17,29)]
def gathered(a):return .008+sum(amp*math.sin(a*n+ph) for amp,n,ph in GATHERS)
PETALS,PETAL_DROP,petal_phase=5,.045,cut.uniform(0,6.28)
def petal(a):return PETAL_DROP*(.5+.5*math.cos(PETALS*a+petal_phase))**4
skirt_t,skirt_layer=[],[]
for layer,(drop,flare) in enumerate(((0,0),(-.022,.025))):
 first=len(skirt_v)
 for j in range(ROWS+1):
  t=j/ROWS
  for s in range(SEGS):
   a=2*math.pi*s/SEGS
   # Longer behind than in front; the chiffon's hem falls lower again at its points.
   back=max(0,math.sin(a))
   z=skirt_top+((hem_z-drop-.02*back-(petal(a) if layer==0 else 0))-skirt_top)*t
   # One curve from waist to hem, as cloth hangs; the drape deepens toward the hem.
   hang=waist_r[s]+.004+panel_flare[s]*t**PANEL_CURVE+sum(amp*math.sin(a*n+ph) for amp,n,ph in drape)*t**1.2
   # The chiffon gathers outside the lining, which hangs inside it, so the two can never cross.
   r=hang+gathered(a)*t**1.2 if layer==0 else hang-.003-flare*t
   x=math.cos(a)*r;y=math.sin(a)*r
   skirt_v.append(Vector((x,y,z)));skirt_t.append(t);skirt_layer.append(layer)
   # Each vertex hangs between its two nearest panels, so the skirt stays one cloth.
   u=s/SEGS*PANELS;i=int(u)%PANELS;f=u-int(u)
   skirt_w.append({'Skirt%02d'%i:1-f,'Skirt%02d'%((i+1)%PANELS):f})
 for j in range(ROWS):
  for s in range(SEGS):
   n=(s+1)%SEGS;row=first+j*SEGS;up=first+(j+1)*SEGS
   skirt_f.append((row+s,row+n,up+n,up+s))
# Tailored looks (partner and coach) have no skirt and no Skirt bones; the waist's outline above still places the belt.
if TAILORED:skirt=None
else:
 bpy.ops.object.select_all(action='DESELECT')
 rig.select_set(True);bpy.context.view_layer.objects.active=rig
 bpy.ops.object.mode_set(mode='EDIT')
 for i in range(PANELS):
  s=round(i*SEGS/PANELS)%SEGS
  bone('Skirt%02d'%i,skirt_v[s],skirt_v[s+ROWS*SEGS],'Hips')
 bpy.ops.object.mode_set(mode='OBJECT')
 skirt=own_mesh('Skirt',skirt_v,skirt_f,skirt_mat,skirt_w)
 # The outer layer's faces (built first) are chiffon; the lining keeps the costume's satin.
 skirt.data.materials.append(chiffon)
 for poly in skirt.data.polygons:
  if skirt_layer[poly.vertices[0]]==0:poly.material_index=1
 # The second UV, shared with the sleeves' fade (only two reach Godot): x is waist (0) to hem (1).
 skirt.data.uv_layers.new(name='UVMap')
 drop_uv=skirt.data.uv_layers.new(name='SleeveFade')
 for li,loop in enumerate(skirt.data.loops):drop_uv.data[li].uv=(skirt_t[loop.vertex_index],0)

# ---- crystals along the neckline, thinning down the bodice (none on the coach) ----
gems=[]
# Menswear's shirt runs to the wrists, so its top edge is the collar only near the middle: out to where
# the tailored neckline climbs onto the shoulder (neckline()), past which a crystal sat alone on the chest.
front=[] if COACH else [v.co.copy() for v in dress.data.vertices if v.co.y<0 and (not MENSWEAR or (abs(v.co.x)<.31*shoulder_l.x+.005 and v.co.z>waist.z+.15))]
if front:
 front_top={}
 for p in front:
  key=round(p.x*40)
  if key not in front_top or p.z>front_top[key].z:front_top[key]=p
 lines=list(front_top.values())
 for p in lines:gems.append(p+Vector((0,-.002,-.004)))
 # Menswear keeps the collar's line and no scatter down the chest.
 for p in [] if MENSWEAR else random.sample(front,min(180,len(front))):
  if random.random()<(p.z-waist.z)/.32:gems.append(p+Vector((0,-.003,0)))
dress_tree=KDTree(len(dress.data.vertices))
for i,v in enumerate(dress.data.vertices):dress_tree.insert(v.co,i)
dress_tree.balance()
dress_names={g.index:g.name for g in dress.vertex_groups}
gem_v,gem_f,gem_w=[],[],[]
template=[(0,0,1),(1,0,0),(0,1,0),(-1,0,0),(0,-1,0),(0,0,-1)]
for c in gems:
 r=random.uniform(.0016,.0029)
 first=len(gem_v)
 for o in template:gem_v.append(c+Vector(o)*r)
 for a,b in ((1,2),(2,3),(3,4),(4,1)):
  gem_f.append((first,first+a,first+b));gem_f.append((first+5,first+b,first+a))
 _,i,_=dress_tree.find(c)
 row={dress_names[g.group]:g.weight for g in dress.data.vertices[i].groups}
 gem_w+= [row]*6
trim_objs=[own_mesh('Crystals',gem_v,gem_f,crystal,gem_w)] if gem_v else []
# A fine band where the skirt meets the bodice.
band_v,band_f,band_w=[],[],[]
for s in range(SEGS):
 a=2*math.pi*s/SEGS;r=waist_r[s]+.0072
 for dz,dr in ((.004,0),(0,.0022),(-.004,0)):
  band_v.append(Vector((math.cos(a)*(r+dr),math.sin(a)*(r+dr),skirt_top+dz)));band_w.append({'Hips':1})
for s in range(SEGS):
 n=(s+1)%SEGS
 for k in range(2):band_f.append((s*3+k,n*3+k,n*3+k+1,s*3+k+1))
# On tailored looks the band is a leather belt.
trim_objs.append(own_mesh('Waist band',band_v,band_f,leather if TAILORED else crystal,band_w))

# ---- over-the-boot tights: their colour ----
# Competition skaters pull skin-tone tights down over the boot (the owner's reference photos,
# 2026-12-10), so the leg runs on unbroken to the blade. The cover is untextured: its colour is
# the leg's own paint just above the boot, averaged in linear light, and lighter, as nylon over
# white leather reads beige in the photos. Tailored looks keep trousers over bare boots.
over_boot=None
if not TAILORED:
 import numpy as np
 paint=next(n.image for n in tights.node_tree.nodes if n.type=='TEX_IMAGE')
 PW,PH=paint.size;px=np.empty(PW*PH*4,dtype=np.float32);paint.pixels.foreach_get(px);px=px.reshape(PH,PW,4)
 uvs=body.data.uv_layers.active.data
 picks=[]
 for poly in body.data.polygons:
  if poly.material_index!=1 or not boot_top-.02<poly.center.z<boot_top+.1:continue
  for li in poly.loop_indices:
   u,v=uvs[li].uv;picks.append(px[min(PH-1,max(0,int(v*PH))),min(PW-1,max(0,int(u*PW))),:3])
 mean=np.mean(picks,axis=0)
 lin=[float(c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4) for c in mean]
 over_boot=material('Tights over boot',tuple(a*.72+b*.28 for a,b in zip(lin,(.90,.88,.82))),0,.48)
 # Past the leather's top edge, over the padded collar and on to the leg, nothing white shows
 # through: the tights are their own tone there, or the lighter tone runs on up the leg as a cuff.
 over_collar=material('Tights over collar',tuple(lin),0,.48)

# ---- steel, sole and laces, built along each foot's own axis ----
parts=[]
for side,flip,sign in (('L',lambda v:v,1),('R',mirror,-1)):
 ankle=flip(ankle_l)
 toe_bone=arm.bones['Foot'+side].tail_local.copy()
 forward=Vector((toe_bone.x-ankle.x,toe_bone.y-ankle.y,0)).normalized()
 lateral=forward.cross(Vector((0,0,1))).normalized()
 foot_pts=[v.co for v in boots.data.vertices if (v.co.x>0)==(sign>0) and v.co.z<ankle_z-.02]
 along=[(p-ankle).dot(forward) for p in foot_pts]
 back,front_end=min(along),max(along)
 at=lambda s,w,z:ankle+forward*s+lateral*w+Vector((0,0,z-ankle.z))
 foot_w={'Foot'+side:1}
 # The boot is lofted, not grown from the foot: a skating boot is stiff, with a
 # firm toe box and a straight shaft, and hides the toes inside it. Each row is a
 # horizontal slice: height, furthest forward, furthest back, half width.
 calf=[v.co for v in boots.data.vertices if (v.co.x>0)==(sign>0)]
 def leg_at(z):
  # A leg is an oval, not a circle: its reach fore and aft and its half width, measured apart.
  near=[p for p in calf if abs(p.z-z)<.012]
  if not near:return .04,-.04,.035
  along=[(p-ankle).dot(forward) for p in near];across=[(p-ankle).dot(lateral) for p in near]
  return max(along),min(along),(max(across)-min(across))/2
 welt=SOLE+.006
 rise=ankle_z-welt
 heel=leg_at(ankle_z+.024)[1]-.003
 rows=[(welt,front_end,back,.042),(welt+rise*.18,front_end,back,.0445),(welt+rise*.42,front_end-.014,back-.001,.0445),
  (welt+rise*.68,front_end-.06,back+.006,.041),(welt+rise*.88,front_end-.105,(back+heel)/2,.038),(ankle_z+.006,.066,heel,.037)]
 for k in range(1,6):
  z=ankle_z+.024*k
  ahead,behind,half=leg_at(z)
  rows.append((z,ahead+.003,behind-.003,half+.003))
 def front_at(z):
  for (z0,f0,_,_),(z1,f1,_,_) in zip(rows,rows[1:]):
   if z0<=z<=z1:return f0+(f1-f0)*(z-z0)/(z1-z0)
  return rows[-1][1]
 RING=40
 v,f,w=[],[],[]
 for z,fr,bk,half in rows:
  centre_s=(fr+bk)/2;reach=(fr-bk)/2
  low=max(0,min(1,(ankle_z-z)/.06))
  blend=max(0,min(1,(z-ankle_z+.01)/.1))
  for j in range(RING):
   a=2*math.pi*j/RING;c,sn=math.cos(a),math.sin(a)
   # Rounder through the shaft, blockier and wider toward the ball of the foot low down.
   power=1-.28*low
   sc=math.copysign(abs(c)**power,c);ss=math.copysign(abs(sn)**power,sn)
   v.append(at(centre_s+reach*sc,half*ss*(1+.13*low*c),z))
   w.append({'Foot'+side:1-blend,'Shin'+side:blend})
 for i in range(len(rows)-1):
  for j in range(RING):
   n=(j+1)%RING;p=i*RING;q=(i+1)*RING
   f.append((p+j,p+n,q+n,q+j))
 f.append(tuple(range(RING-1,-1,-1)))
 parts.append(own_mesh('Boot '+side,v,f,leather,w))
 boot_rings=[v[i*RING:(i+1)*RING] for i in range(len(rows))];boot_obj=parts[-1]
 # A dark padded collar closes the top of the shaft around the leg.
 z,fr,bk,half=rows[-1]
 centre_s=(fr+bk)/2;reach=(fr-bk)/2
 v,f,w=[],[],[]
 for rise,grow in ((-.003,1.005),(.002,1.02),(.005,.985)):
  for j in range(RING):
   a=2*math.pi*j/RING
   v.append(at(centre_s+reach*grow*math.cos(a),half*grow*math.sin(a),z+rise));w.append({'Shin'+side:1})
 for i in range(2):
  for j in range(RING):
   n=(j+1)%RING;p=i*RING;q=(i+1)*RING
   f.append((p+j,p+n,q+n,q+j))
 parts.append(own_mesh('Boot collar '+side,v,f,sole_mat,w))
 if over_boot:
  # The tights over the boot: a shell lofted on the boot's own columns, 1.2 mm proud of the
  # leather. Its hem lies on the sole at the heel and along the sides, and climbs over the
  # instep in front of the ball of the foot, so the toe box stays white. It stands clear of
  # the laces where they cross the front, wraps the padded collar, and ends on the leg above.
  ob_top=rows[-1][0];ob_lift=ankle_z-welt
  def on_boot(z,j):
   for i in range(len(rows)-1):
    z0,z1=rows[i][0],rows[i+1][0]
    if z0<=z<=z1:return boot_rings[i][j].lerp(boot_rings[i+1][j],(z-z0)/(z1-z0))
   return (boot_rings[-1] if z>ob_top else boot_rings[0])[j].copy()
  HEM_SOLE=welt+.004;HEM_TOE=welt+ob_lift*.62
  toe_from,vamp=front_end-.125,front_end-.07
  def ob_hem(s):
   k=max(0,min(1,(s-toe_from)/(vamp-toe_from)));k=k*k*(3-2*k)
   return HEM_SOLE+(HEM_TOE-HEM_SOLE)*k
  # The leather itself, to measure the cover's clearance against. Its faces are wound one way
  # throughout; which way is read once from how they face the boot's middle.
  # (v and f hold the collar by now: the boot is read back from its own mesh.)
  # Its triangles as exported, so the folds along the quads' diagonals are the rendered ones.
  leather_at=[p.co.copy() for p in boot_obj.data.vertices]
  boot_obj.data.calc_loop_triangles()
  boot_bvh=BVHTree.FromPolygons(leather_at,[tuple(t.vertices) for t in boot_obj.data.loop_triangles])
  boot_mid=sum(leather_at,Vector())/len(leather_at)
  facing=sum((boot_bvh.find_nearest(c)[1] or Vector()).dot(c-boot_mid) for c in leather_at[::7])
  outward=1 if facing>=0 else -1
  cleared=[]
  starts=[]
  for j in range(RING):
   z=HEM_SOLE
   while z<ob_top-.02 and z<ob_hem((on_boot(z,j)-ankle).dot(forward)):z+=.0005
   starts.append(z)
  K=32
  cv,cf,cw=[],[],[]
  for k in range(K+1):
   zs=[s+(ob_top-s)*k/K for s in starts]
   centre_at={}
   for j in range(RING):
    z=zs[j];p=on_boot(z,j)
    key=round(z,4)
    if key not in centre_at:
     ring=[on_boot(z,i) for i in range(RING)]
     centre_at[key]=sum(ring,Vector())/RING
    out=p-centre_at[key];out.z=0
    out=out.normalized() if out.length>1e-6 else Vector((0,0,0))
    l=(p-ankle).dot(lateral)
    ahead=(p-centre_at[key]).dot(forward)>0
    # The hem tucks in to the leather, so its edge shows no gap.
    q=p+out*(.0004 if k==0 else .0012)
    # The laces cross at the shaft's front line across their whole 32 mm, each a straight
    # chord climbing 13 mm, so toward their ends, and where the instep bends, they stand clear
    # of the leather: the tights stretch flat over them, a panel 3.8 mm proud of the crossing
    # (its 2.3 mm cord and a margin) that slopes back to the leather beyond the laces' ends.
    # The hem rides the panel too, 2.8 mm under it, an elastic lip rather than a step down to
    # the leather that the ambient occlusion darkens into a crease.
    if ahead and z>rows[2][0]+.006:
     z0=rows[2][0]+.012+max(0,math.floor((z-rows[2][0]-.012)/.0135))*.0135
     t=max(0,min(1,(z-z0)/.013))
     cross=front_at(z0)+(front_at(z0+.013)-front_at(z0))*t
     tent=max(front_at(z),cross)+(.001 if k==0 else .0038)-max(0,abs(l)-.017)*.6
     s=(q-ankle).dot(forward)
     if s<tent:
      # Out from the leather, as far as the leather faces forward. Straight forward slid the
      # hem along the near-flat top of the forefoot instead of lifting it, by the panel's
      # 13.5 mm sawtooth, and the hem's edge zigzagged over the vamp. Laces lie flat there.
      hit,nrm,_,_=boot_bvh.find_nearest(q)
      lift_dir=nrm*outward if hit is not None else forward
      q=q+lift_dir*(tent-s)*max(0,lift_dir.dot(forward))
    # Clear of the leather along its own normal. The push above is sideways, which gives no
    # clearance on top of the forefoot, where the leather lies nearly flat, and the straight
    # interpolation between the boot's rows dips under its curve there: the leather broke
    # through the cover in ragged patches over the toe box.
    # (Not off the sole's cap: a hem point by the sole would be pushed down into the ice.)
    hit,nrm,_,_=boot_bvh.find_nearest(q)
    if hit is not None and nrm.z*outward>-.7:
     nrm=nrm*outward
     want=.0004 if k==0 else .0012
     gap=(q-hit).dot(nrm)
     if gap<want:
      q=q+nrm*(want-gap);cleared.append(want-gap)
    cv.append(q)
    blend=max(0,min(1,(z-ankle_z+.01)/.1))
    cw.append({'Foot'+side:1-blend,'Shin'+side:blend})
  # Over the collar (1.02 of the shaft's top at its widest) and on to the leg above it.
  z,fr,bk,half=rows[-1]
  cs=(fr+bk)/2;reach=(fr-bk)/2
  leg=[p.co for p in body.data.vertices if (p.co.x>0)==(sign>0) and abs(p.co.z-(ob_top+.014))<.006]
  if leg:
   along=[(p-ankle).dot(forward) for p in leg];across=[(p-ankle).dot(lateral) for p in leg]
   lcs=(max(along)+min(along))/2;lreach=(max(along)-min(along))/2;lhalf=(max(across)-min(across))/2
  else:
   lcs,lreach,lhalf=cs,reach-.003,half-.003
  for j in range(RING):
   a=2*math.pi*j/RING
   cv.append(at(cs+(reach*1.02+.0015)*math.cos(a),(half*1.02+.0015)*math.sin(a),ob_top+.003));cw.append({'Shin'+side:1})
  # The top ring tucks 1.5 mm into the leg, column by column, so the leg closes its edge. An oval
  # sized from the leg's extremes stood 11 mm off the shin and sank 2.5 mm into the calf: the
  # cover ended as an open tube in front and a step behind. Even 1.2 mm off the leg left a slit
  # that showed the shaft's white inside, the leg's skin being cut away within the boot.
  body.data.calc_loop_triangles()
  leg_bvh=BVHTree.FromPolygons([p.co for p in body.data.vertices],[tuple(t.vertices) for t in body.data.loop_triangles])
  zz=ob_top+.014
  mid=sum(leg,Vector())/len(leg) if leg else at(lcs,0,zz)
  mid=Vector((mid.x,mid.y,zz))
  for j in range(RING):
   a=2*math.pi*j/RING
   oval=at(lcs+(lreach+.0012)*math.cos(a),(lhalf+.0012)*math.sin(a),zz)
   d=forward*math.cos(a)+lateral*math.sin(a)
   hit,nrm,_,_=leg_bvh.ray_cast(mid,d,.08)
   cv.append(hit-d*.0015/max(.3,abs(d.dot(nrm))) if hit is not None else oval);cw.append({'Shin'+side:1})
  for i in range(K+2):
   for j in range(RING):
    n=(j+1)%RING;p=i*RING;q=(i+1)*RING
    cf.append((p+j,p+n,q+n,q+j))
  print('COVER %s: %d of %d points lifted clear of the leather, by up to %.1f mm'%(side,len(cleared),len(cv),1000*max(cleared,default=0)))
  cover=own_mesh('Tights over boot '+side,cv,cf,over_boot,cw)
  cover.data.materials.append(over_collar)
  for poly in cover.data.polygons:
   if poly.index>=(K+1)*RING:poly.material_index=1
  # Between its points too: the cover's flat faces chord across the toe box's curve, and the
  # leather's quads fold along their diagonals, so the leather can rise through a face whose
  # corners all stand clear. Each face's middle and edge midpoints must clear it by 0.4 mm;
  # a face that falls short lifts its corners by the shortfall, until none does.
  on_leather=(K+1)*RING
  def sample_lifts():
   cover.data.calc_loop_triangles()
   co=cover.data.vertices
   lift={}
   for t in cover.data.loop_triangles:
    # Only the rings on the boot: the last two step in over the collar on to the leg, which
    # can be narrower than the shaft, and would read as centimetres under the leather.
    if max(t.vertices)>=on_leather:continue
    a,b,c=(co[i].co for i in t.vertices)
    for p in ((a+b+c)/3,(a+b)/2,(b+c)/2,(c+a)/2):
     hit,nrm,_,_=boot_bvh.find_nearest(p)
     if hit is None or nrm.z*outward<=-.7:continue
     short=.0004-(p-hit).dot(nrm*outward)
     if short>0:
      for i in t.vertices:lift[i]=max(lift.get(i,0),short)
   return lift
  first=None
  for _ in range(6):
   lift=sample_lifts()
   if first is None:first=(len(lift),1000*max(lift.values(),default=0))
   if not lift:break
   for i,d in lift.items():
    p=cover.data.vertices[i].co
    hit,nrm,_,_=boot_bvh.find_nearest(p)
    if hit is not None:cover.data.vertices[i].co=p+nrm*outward*d
  left=sample_lifts()
  print('COVER %s: faces short of the leather on %d corners, by up to %.1f mm; after lifting, %d corners, up to %.2f mm'%(side,first[0],first[1],len(left),1000*max(left.values(),default=0)))
  # Its rings climb at a different height in each column, from that column's hem, so its own
  # smooth normals band across the shaft: it takes the boot's, and shades as leather under cloth.
  dt=cover.modifiers.new('Boot normals','DATA_TRANSFER');dt.object=boot_obj
  dt.use_loop_data=True;dt.data_types_loops={'CUSTOM_NORMAL'};dt.loop_mapping='POLYINTERP_NEAREST'
  bpy.ops.object.select_all(action='DESELECT');cover.select_set(True);bpy.context.view_layer.objects.active=cover
  bpy.ops.object.modifier_apply(modifier=dt.name)
  parts.append(cover)
 if TAILORED:
  # The trousers over the boot (is_trouser kept the leg's faces down to the slanted hem): every
  # trouser point inside the boot's outline, grown by an ease that deepens toward the hem, is lifted
  # out to it. Above the shaft the outline shrinks back to nothing by FLARE_TOP, so the leg tapers
  # into the cloth above with no step. Below the shaft's top the cloth takes the boot's own
  # Foot/Shin weights, so the two bend at the ankle as one.
  FLARE_TOP=boot_top+.12
  def boot_at(z):
   for (z0,*a),(z1,*b) in zip(rows,rows[1:]):
    if z0<=z<=z1:return [x+(y-x)*(z-z0)/(z1-z0) for x,y in zip(a,b)]
   return list(rows[-1][1:]) if z>rows[-1][0] else list(rows[0][1:])
  shaft_top=rows[-1][0]
  def clear(co):
   if co.z>=FLARE_TOP:return co
   fr,bk,half=boot_at(min(co.z,shaft_top))
   drop=max(0,min(1,(shaft_top-co.z)/(shaft_top-TROUSER_HEM_BACK)))
   ease=.007+.007*drop
   # Full clearance until 1.5 cm above the shaft, past its padded collar, then tapering away.
   grow=1 if co.z<=shaft_top+.015 else (FLARE_TOP-co.z)/(FLARE_TOP-shaft_top-.015)
   cs=(fr+bk)/2;reach=((fr-bk)/2+ease)*grow;wide=(half+ease)*grow
   s=(co-ankle).dot(forward)-cs;l=(co-ankle).dot(lateral)
   r=math.hypot(s/reach,l/wide) if reach>1e-6 and wide>1e-6 else 2
   if r>=1 or r<1e-6:return co
   return at(cs+s/r,l/r,co.z)
  tm=trousers.data
  mine=[v for v in tm.vertices if (v.co.x>0)==(sign>0) and v.co.z<FLARE_TOP]
  edges={}
  for poly in tm.polygons:
   for e in poly.edge_keys:edges[e]=edges.get(e,0)+1
  rim={i for e,n in edges.items() if n==1 for i in e}
  for v in mine:
   if v.index in rim and v.co.z<boot_top:v.co.z=trouser_hem(v.co)
   v.co=clear(v.co)
  # Lifting leaves kinks where neighbours were pushed by different amounts: relax across, then clear again.
  near={v.index:set() for v in mine}
  for (i,j),n in edges.items():
   if i in near and j in near:near[i].add(j);near[j].add(i)
  for _ in range(4):
   moved={}
   for v in mine:
    if v.index in rim or not near[v.index]:continue
    avg=sum((tm.vertices[j].co for j in near[v.index]),Vector())/len(near[v.index])
    moved[v.index]=Vector((v.co.x*.5+avg.x*.5,v.co.y*.5+avg.y*.5,v.co.z))
   for i,co in moved.items():tm.vertices[i].co=clear(co)
  names_t={g.index:g.name for g in trousers.vertex_groups}
  for v in mine:
   if v.co.z>boot_top+.02:continue
   blend=max(0,min(1,(v.co.z-ankle_z+.01)/.1))
   for g in list(v.groups):
    if names_t[g.group] not in ('Foot'+side,'Shin'+side):trousers.vertex_groups[g.group].remove([v.index])
   for name,wt in (('Foot'+side,1-blend),('Shin'+side,blend)):
    (trousers.vertex_groups.get(name) or trousers.vertex_groups.new(name=name)).add([v.index],wt,'REPLACE')
  tm.update()
 if not COACH:
  # Rocker blade: bows along a 2.1 m radius, then sweeps up into the toe pick.
  v,f,w=[],[],[]
  N=44;start=back-.025;end=front_end+.002;mid=(start+end)*.5
  for i in range(N+1):
   s=start+(end-start)*i/N;d=s-mid;rise=d*d/(2*2.1)
   if s>end-.035:rise+=((s-(end-.035))/.035)**2*.012
   for z,wd in ((rise,.0014),(SOLE*.62,.0014),(SOLE*.62,-.0014),(rise,-.0014)):
    v.append(at(s,wd,z));w.append(foot_w)
  for i in range(N):
   for k in range(4):
    a=i*4+k;b=i*4+(k+1)%4
    f.append((a,b,b+4,a+4))
  f.append((0,3,2,1));f.append((N*4,N*4+1,N*4+2,N*4+3))
  parts.append(own_mesh('Blade '+side,v,f,steel,w))
  # Stanchions and plates carrying the blade under heel and ball.
  v,f,w=[],[],[]
  for s0,s1,hw in ((back+.02,back+.075,.016),(front_end-.115,front_end-.02,.021)):
   for s,sp in ((s0,.7),(s1,.7),(s1,1),(s0,1)):
    pass
   base_i=len(v)
   for z,scale in ((SOLE*.45,.25),(SOLE*.95,1)):
    for s,wd in ((s0,hw),(s1,hw),(s1,-hw),(s0,-hw)):
     v.append(at(s,wd*scale,z));w.append(foot_w)
   for k in range(4):
    a=base_i+k;b=base_i+(k+1)%4
    f.append((a,b,b+4,a+4))
   f.append((base_i+4,base_i+5,base_i+6,base_i+7))
  parts.append(own_mesh('Stanchions '+side,v,f,steel,w))
 # Leather sole and stacked heel.
 v,f,w=[],[],[]
 half=.5*(front_end-back);centre_s=.5*(front_end+back);R=20
 for ring,(z,sc) in enumerate(((SOLE*.98,.98),(SOLE+.006,1.0))):
  for i in range(R):
   a=2*math.pi*i/R
   s=centre_s+math.cos(a)*half*sc
   wd=math.sin(a)*(.036+.009*(s-back)/(front_end-back))*sc
   v.append(at(s,wd,z));w.append(foot_w)
 for i in range(R):
  n=(i+1)%R
  f.append((i,n,n+R,i+R))
 f.append(tuple(range(R-1,-1,-1)))
 parts.append(own_mesh('Sole '+side,v,f,sole_mat,w))
 # Laces crossing the instep and shaft, on the boot's own front line.
 v,f,w=[],[],[]
 # Under tailored trousers the laces stop at the hem (each crossing climbs 13 mm): higher up they stand proud of the oval shaft and poke through the cloth.
 lace_top=min(rows[-1][0]-.012,TROUSER_HEM_FRONT-.013) if TAILORED else rows[-1][0]-.012
 z=rows[2][0]+.012
 while z<lace_top:
  for wa,wb in ((-.016,.016),(.016,-.016)):
   a=at(front_at(z)+.0012,wa,z);b=at(front_at(z+.013)+.0012,wb,z+.013)
   base_i=len(v)
   u=(b-a).normalized();n=u.cross(forward).normalized()*.0011;m=u.cross(n).normalized()*.0011
   for c in (a,b):
    if over_boot:
     # Under the tights the laces bend at the ankle with the boot and the cloth over them, on
     # the boot's own Foot/Shin blend: bound to one bone they would push through when it flexes.
     lb=max(0,min(1,(c.z-ankle_z+.01)/.1))
     v.extend([c+n,c+m,c-n,c-m]);w.extend([{'Foot'+side:1-lb,'Shin'+side:lb}]*4)
     continue
    v.extend([c+n,c+m,c-n,c-m]);w.extend([{'Foot'+side:1} if z<ankle_z else {'Shin'+side:1}]*4)
   for j in range(4):
    p=(j+1)%4
    f.append((base_i+j,base_i+p,base_i+4+p,base_i+4+j))
  z+=.0135
 parts.append(own_mesh('Laces '+side,v,f,lace_mat,w))
bpy.data.objects.remove(boots)
# ---- face and hair ----
# Each eye is two shells, and neither's UVs fit this texture, which is one iris filling
# the image: they blank or bloody the eye. The outer shell stays, with the iris projected
# straight onto its front at a real 6.2 mm radius; beyond it the image's edge is sclera.
IRIS_RADIUS=.0062
IRIS_IN_IMAGE=.42
EYE_SEAT_LEAST=.0003
EYE_SEAT_MOST=.0008
def outer_shell(uvs):return all(u>.8 and v<.25 for u,v in uvs)
def project_iris(obj):
 mesh=obj.data
 for sign in (1,-1):
  shell=[v.co for v in mesh.vertices if (v.co.x>0)==(sign>0)]
  mid=sum(shell,Vector())/len(shell)
  for poly in mesh.polygons:
   if (mesh.vertices[poly.vertices[0]].co.x>0)!=(sign>0):continue
   for li in poly.loop_indices:
    p=mesh.vertices[mesh.loops[li].vertex_index].co
    u=.5+(p.x-mid.x)/IRIS_RADIUS*IRIS_IN_IMAGE
    w=.5+(p.z-mid.z)/IRIS_RADIUS*IRIS_IN_IMAGE
    # Left unclamped: shaders/eye.gdshader clamps per pixel, after the gaze moves the iris.
    mesh.uv_layers[0].data[li].uv=(u,w)
 # The fitted shell stands proud of the lower lid at the outer corners. Seat it deeper
 # there and only slightly at the top, where seating shows the lid's inside.
 for sign in (1,-1):
  shell=[v for v in mesh.vertices if (v.co.x>0)==(sign>0)]
  mid=sum((v.co for v in shell),Vector())/len(shell)
  reach=max(abs(v.co.x-mid.x) for v in shell)
  for v in shell:
   toward=max(0,min(1,.5+.5*((mid.z-v.co.z)+(v.co.x-mid.x)*sign)/reach))
   v.co.y+=EYE_SEAT_LEAST+(EYE_SEAT_MOST-EYE_SEAT_LEAST)*toward*toward
 return obj
proxies=[project_iris(fit_proxy('high-poly',eye,'Head',outer_shell)),fit_proxy('eyebrow001',brow,'Head'),fit_proxy('eyelashes02',lash,'Head'),fit_proxy(LOOK['hair'] if LOOK else 'ponytail01',hair,'Head')]

# ---- one skinned mesh ----
everything=[o for o in (body,dress,sheer,skirt,trousers) if o]+seams+trim_objs+parts+proxies
bpy.ops.object.select_all(action='DESELECT')
for o in everything:
 o.select_set(True)
 mod=o.modifiers.get('Armature') or o.modifiers.new('Armature','ARMATURE');mod.object=rig
 o.parent=rig
bpy.context.view_layer.objects.active=body
bpy.ops.object.join()
# ---- the blink ----
# The eye is a dome and the lids ride on it, so a blink turns each lid about the eye's
# centre. How far depends on the opening at that column, found by looking at the face
# from the front: it pinches to nothing at the corners, so they stay put. The upper lid
# does most of the travel, and the skin above it stretches, out to the brow.
def add_blink(obj):
 UPPER_SHARE=.78
 OVERLAP=math.radians(1.5)
 UPPER_REACH=math.radians(42)
 LOWER_REACH=math.radians(30)
 LID_LIFT=.0006
 LASH_LENGTH=.62 # the proxy's lashes are stage lashes at full length
 mesh=obj.data
 names=[m.name for m in mesh.materials]
 skin_i,eye_i,lash_i=names.index('Warm porcelain'),names.index('Eyes'),names.index('Lashes')
 def verts_of(i):return {v for p in mesh.polygons if p.material_index==i for v in p.vertices}
 eye_v,skin_v,lash_v=verts_of(eye_i),verts_of(skin_i),verts_of(lash_i)
 faces=[p for p in mesh.polygons if p.material_index in (skin_i,eye_i)]
 tree=BVHTree.FromPolygons([v.co for v in mesh.vertices],[tuple(p.vertices) for p in faces])
 # Lash cards, by connected piece: a whole card belongs to one lid.
 parent={i:i for i in lash_v}
 def find(i):
  while parent[i]!=i:
   parent[i]=parent[parent[i]];i=parent[i]
  return i
 for p in mesh.polygons:
  if p.material_index==lash_i:
   for a,b in zip(p.vertices,p.vertices[1:]):parent[find(a)]=find(b)
 pieces={}
 for i in lash_v:pieces.setdefault(find(i),[]).append(i)
 print('BLINK lash pieces',len(pieces))
 basis=obj.shape_key_add(name='Basis',from_mix=False)
 blink=obj.shape_key_add(name='Blink',from_mix=False)
 moved=0
 for sign in (1,-1):
  dome=[mesh.vertices[i].co for i in eye_v if (mesh.vertices[i].co.x>0)==(sign>0)]
  lo=Vector([min(p[k] for p in dome) for k in range(3)]);hi=Vector([max(p[k] for p in dome) for k in range(3)])
  R=(hi.x-lo.x)/2
  C=Vector(((lo.x+hi.x)/2,lo.y+R,(lo.z+hi.z)/2))
  def angle(p):return math.atan2(p.z-C.z,-(p.y-C.y))
  # Each column's opening, as angles about the eye's centre.
  STEP=.0005
  columns=[]
  for c in range(int(2*R/STEP)+1):
   x=C.x-R+c*STEP
   seen=[]
   for r in range(int(2*R/.00025)+1):
    z=C.z-R+r*.00025
    loc,_,face,_=tree.ray_cast(Vector((x,C.y-.06,z)),Vector((0,1,0)))
    if loc is not None and faces[face].material_index==eye_i:seen.append(angle(loc))
   columns.append((x,max(seen),min(seen)) if len(seen)>=2 else (x,None,None))
  open_at=[(x,up-low) if up is not None else (x,0.0) for x,up,low in columns]
  # A short moving average, so a mesh edge does not show as a notch along the lid.
  soft=[sum(open_at[j][1] for j in range(max(0,c-3),min(len(open_at),c+4)))/(min(len(open_at),c+4)-max(0,c-3)) for c in range(len(open_at))]
  known=[(x,up,low) for x,up,low in columns if up is not None]
  def at_column(x):
   f=(x-(C.x-R))/STEP
   c=max(0,min(len(soft)-2,int(f)));t=max(0,min(1,f-c))
   wide=soft[c]*(1-t)+soft[c+1]*t
   near=min(known,key=lambda k:abs(k[0]-x))
   return wide,near[1],near[2]
  def turned(p,by,lift):
   d=Vector((0,p.y-C.y,p.z-C.z))
   r=d.length+lift
   a=angle(p)-by
   return Vector((p.x,C.y-r*math.cos(a),C.z+r*math.sin(a)))
  # Lashes: shortened toward the lid's edge, then carried by a column further in than
  # their own, because their tips fan out past the corner, where the lid hardly travels.
  first,last=known[0][0],known[-1][0]
  for piece in pieces.values():
   if (mesh.vertices[piece[0]].co.x>0)!=(sign>0):continue
   is_upper=sum(mesh.vertices[i].co.z for i in piece)/len(piece)>C.z
   for i in piece:
    p=mesh.vertices[i].co.copy()
    x=max(first,min(last,p.x))
    wide,up,low=at_column(x)
    root=up if is_upper else low
    # Only what stands outward of the lid's edge shortens, measured on this column's
    # circle of the dome, which is smaller than the dome near the corners.
    out=(angle(p)-root)*(1 if is_upper else -1)
    # Anything the proxy left inside the opening goes back to the lid's edge: lashes grow
    # from the lid, and a root lying over the eye shows the sclera through the hairs.
    a=root+(angle(p)-root)*LASH_LENGTH if out>0 else root
    rim=math.sqrt(max(0,R*R-(x-C.x)**2))
    across=(p-Vector((p.x,C.y,C.z))).length
    r=rim+(across-rim)*LASH_LENGTH if across>rim else across
    x_short=x+(p.x-x)*LASH_LENGTH
    short=Vector((x_short,C.y-r*math.cos(a),C.z+r*math.sin(a)))
    mesh.vertices[i].co=short
    basis.data[i].co=short
    wide=at_column(C.x+(x-C.x)*.92)[0]
    by=wide*UPPER_SHARE+OVERLAP if is_upper else -(wide*(1-UPPER_SHARE)+OVERLAP)
    blink.data[i].co=turned(short,by,0)
    moved+=1
  for i in skin_v:
   p=mesh.vertices[i].co
   if (p.x>0)!=(sign>0) or p.y>C.y:continue
   wide,up,low=at_column(p.x)
   if wide<=0:continue
   dist=(p-C).length
   if dist<R*.97:continue
   # Fades out with distance too, so nothing moved sits beside something held.
   fade=max(0,min(1,(R*1.7-dist)/(R*.5)))
   if fade<=0:continue
   a=angle(p)
   upper_turn=wide*UPPER_SHARE+OVERLAP
   lower_turn=wide*(1-UPPER_SHARE)+OVERLAP
   if a>=(up+low)/2:
    w=fade*max(0,1-max(0,a-up)/UPPER_REACH)**1.2
    blink.data[i].co=turned(p,upper_turn*w,LID_LIFT*w)
   else:
    w=fade*max(0,1-max(0,low-a)/LOWER_REACH)**1.2
    blink.data[i].co=turned(p,-lower_turn*w,LID_LIFT*w)
   moved+=1
  print('BLINK eye %+d: centre %s radius %.4f, %d columns, widest opening %.1f degrees'%(sign,tuple(round(k,4) for k in C),R,len(known),math.degrees(max(soft))))
 print('BLINK moved %d vertices'%moved)
add_blink(bpy.context.view_layer.objects.active)
rig.select_set(True);bpy.context.view_layer.objects.active=rig
source=ROOT/'assets/source';source.mkdir(parents=True,exist_ok=True)
# A rival is rebuilt from this script and its RIVALS entry; only the athlete keeps a .blend.
if not LOOK:
 bpy.ops.file.pack_all()
 bpy.ops.wm.save_as_mainfile(filepath=str(source/'skater-athlete.blend'))
bpy.ops.export_scene.gltf(filepath=str(OUT/f'{NAME}.glb'),export_format='GLB',use_selection=True,export_animations=False,export_apply=False,export_image_format='AUTO')
print('ATHLETE: %d polygons, height %.3f m'%(len(bpy.context.view_layer.objects['Athlete'].data.polygons) if 'Athlete' in bpy.context.view_layer.objects else -1,top_of_head))
