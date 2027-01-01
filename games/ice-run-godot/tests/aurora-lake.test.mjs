// Alaskan Aurora Borealis Night Lake (game/venues.ts "aurora-lake") through the Godot arena:
// the free-skate entry, the snow apron / glowing shore / Alaskan peaks / black spruce / stars /
// aurora curtains / glow lights built under dressing by apply_venue(), and nothing piercing the
// ice inside the 56 m skating clearing. Scenery only: no collision is added in GDScript.
import './own-saves.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {venueById} from '../runtime/game/venues.js';

const PROJECT_DIR=fileURLToPath(new URL('..',import.meta.url));
const AURORA=venueById('aurora-lake');

test('arena.gd builds the aurora lake and main.gd offers it in free skate next to the Glacial Tarn',()=>{
 const arena=readFileSync(new URL('../scripts/arena.gd',import.meta.url),'utf8');
 const main=readFileSync(new URL('../scripts/main.gd',import.meta.url),'utf8');
 assert.match(arena,/func add_aurora_lake\(\)/);
 assert.match(arena,/func add_aurora_peaks\(\)/);
 assert.match(arena,/func add_aurora_spruce\(\)/);
 assert.match(arena,/func add_aurora_stars\(\)/);
 assert.match(arena,/func add_aurora_curtains\(\)/);
 assert.match(arena,/func add_aurora_glow\(\)/);
 assert.match(arena,/elif is_aurora:/);
 assert.match(main,/Free skate   \/   Alaskan Aurora Borealis Night Lake",func\(\):start_game\("free",0,false,\{"venue":"aurora-lake"\}\)/);
 const shader=readFileSync(new URL('../shaders/ice.gdshader',import.meta.url),'utf8');
 assert.match(shader,/uniform float aurora_mode = 0\.0;/);
 assert.match(arena,/set_shader_parameter\("aurora_mode",1.0 if is_aurora else 0.0\)/);
});

const godotBin=process.env.GODOT_BIN||'godot4';
function hasGodot(){
 try{execFileSync(godotBin,['--version'],{stdio:'ignore'});return true;}catch{return false;}
}

// Builds the arena headless and applies the venue. MultiMesh instance transforms live in the
// RenderingServer, which the headless dummy discards, so a RecordingArena subclass records the
// transforms at the instances() boundary. For every dressing mesh the probe reports its world
// AABB and vertex-level clearing stats: whether any vertex lies inside the 56 m skating
// clearing (sim x -28..28, sim y -10..46 -> Godot z 18-y) below 2 m — the skating space, so
// sky scenery overhead is not an obstruction — and the lowest such vertex.
const PROBE=`extends SceneTree

class RecordingArena extends "res://scripts/arena.gd":
	var batches: Array = []
	func instances(mesh: Mesh, transforms: Array[Transform3D], colors: Array[Color], material: Material, parent: Node3D = null) -> void:
		var p: Node3D = parent if parent != null else self
		super(mesh, transforms, colors, material, parent)
		batches.append({"node": p.get_child(p.get_child_count() - 1), "transforms": transforms.duplicate(), "mesh": mesh, "mesh_aabb": mesh.get_aabb()})

func aabb_of(local: AABB, xforms: Array) -> Dictionary:
	var world := AABB(Vector3.ZERO, Vector3.ZERO)
	var first := true
	for tr in xforms:
		for i in 8:
			var corner := local.position + Vector3(float(i & 1) * local.size.x, float((i >> 1) & 1) * local.size.y, float((i >> 2) & 1) * local.size.z)
			var p: Vector3 = tr * corner
			if first:
				world = AABB(p, Vector3.ZERO)
				first = false
			else:
				world = world.expand(p)
	return {"min": [world.position.x, world.position.y, world.position.z], "max": [world.end.x, world.end.y, world.end.z]}

func clearing_stats(verts: PackedVector3Array, xforms: Array) -> Dictionary:
	var min_y := INF
	var any := false
	for tr in xforms:
		for v in verts:
			var p: Vector3 = tr * v
			if p.x > -28.0 and p.x < 28.0 and p.z > -28.0 and p.z < 28.0 and p.y < 2.0:
				any = true
				min_y = minf(min_y, p.y)
	return {"overlap": any, "min_y": min_y if any else null}

func mesh_verts(mesh: Mesh) -> PackedVector3Array:
	if mesh == null or mesh.get_surface_count() == 0:
		return PackedVector3Array()
	return mesh.surface_get_arrays(0)[Mesh.ARRAY_VERTEX]

func collect(node: Node, meshes: Array, names: Array, groups: Array) -> void:
	for child in node.get_children():
		names.append(str(child.name))
		if child is MultiMeshInstance3D:
			pass   # measured through the recorded instances() batches instead
		elif child is VisualInstance3D:
			var vi := child as VisualInstance3D
			var gt: Transform3D = vi.global_transform
			var box: Dictionary = aabb_of(vi.get_aabb(), [gt])
			var verts := PackedVector3Array()
			if child is MeshInstance3D:
				verts = mesh_verts((child as MeshInstance3D).mesh)
			var cl: Dictionary = clearing_stats(verts, [gt])
			meshes.append({"name": str(child.name), "parent": str(child.get_parent().name), "min": box["min"], "max": box["max"], "clearing": cl})
		elif child is Node3D:
			groups.append({"name": str(child.name), "children": child.get_child_count()})
		collect(child, meshes, names, groups)

func _initialize() -> void:
	var args := OS.get_cmdline_user_args()
	var data: Array = JSON.parse_string(FileAccess.get_file_as_string(args[0]))
	var arena := RecordingArena.new()
	root.add_child(arena)
	await process_frame   # let _ready build the arena before dressing it
	var report := {}
	for v in data:
		arena.batches.clear()
		arena.apply_venue(v)
		for child in arena.dressing.get_children():
			if child.is_queued_for_deletion():
				arena.dressing.remove_child(child)
				child.free()
		var meshes: Array = []
		var names: Array = []
		var groups: Array = []
		collect(arena.dressing, meshes, names, groups)
		var batches: Array = []
		for b in arena.batches:
			var node: Node3D = b["node"]
			if not is_instance_valid(node):
				continue
			var xforms: Array = []
			for tr in b["transforms"]:
				xforms.append(node.get_parent().global_transform * tr)
			var box: Dictionary = aabb_of(b["mesh_aabb"], xforms)
			var cl: Dictionary = clearing_stats(mesh_verts(b["mesh"]), xforms)
			batches.append({"name": str(node.name), "parent": str(node.get_parent().name), "min": box["min"], "max": box["max"], "instances": b["transforms"].size(), "clearing": cl})
		var sheet: Vector2 = (arena.ice_sheet.mesh as PlaneMesh).size
		var im := arena.ice_material
		var ice := {"river": float(im.get_shader_parameter("river_mode")), "tarn": float(im.get_shader_parameter("tarn_mode")), "fjord": float(im.get_shader_parameter("fjord_mode")), "aurora": float(im.get_shader_parameter("aurora_mode")), "depth": float(im.get_shader_parameter("river_depth"))}
		report[str(v["id"])] = {"venue_id": arena.venue_id, "boards_hidden": not arena.boards.visible, "slab_hidden": not arena.floor_slab.visible, "sheet": [sheet.x, sheet.y], "ice": ice, "names": names, "groups": groups, "meshes": meshes, "batches": batches}
	print("VENUE_PROBE " + JSON.stringify(report))
	quit(0)
`;

test('aurora-lake builds its scenery headless and nothing pierces the ice',{skip:!hasGodot()&&`no Godot (${godotBin})`,timeout:120000},()=>{
 const probePath=join(tmpdir(),`ew_aurora_probe_${process.pid}.gd`);
 const dataPath=join(tmpdir(),`ew_aurora_venue_${process.pid}.json`);
 writeFileSync(probePath,PROBE,'utf8');
 writeFileSync(dataPath,JSON.stringify([AURORA]),'utf8');
 try{
  const out=execFileSync(godotBin,['--headless','--path',PROJECT_DIR,'--script',probePath,'--',dataPath],{encoding:'utf8',timeout:90000});
  const line=out.split('\n').find(l=>l.startsWith('VENUE_PROBE '));
  assert.ok(line,`expected VENUE_PROBE output, got:\n${out}`);
  const r=JSON.parse(line.slice('VENUE_PROBE '.length))['aurora-lake'];
  assert.equal(r.venue_id,'aurora-lake');
  assert.equal(r.boards_hidden,true,'no rink boards on the frozen lake');
  assert.equal(r.slab_hidden,true,'no floor slab under the lake clearing');
  assert.deepEqual(r.sheet,[56,56],'the lake keeps the 56 m clearing, like the Glacial Tarn');
  assert.deepEqual(r.ice,{river:1,tarn:0,fjord:0,aurora:1,depth:2},'the lake wears night black-glass mode over 2 m of boreal water');
  for(const n of ['LakeApron','AuroraShore','AuroraPeaks','AuroraSpruce','AuroraStars','AuroraCurtains','AuroraGlow'])
   assert.ok(r.names.includes(n),`scenery node ${n} exists under dressing`);
  const all=[...r.meshes,...r.batches];
  const spruce=r.batches.find(m=>m.name==='AuroraSpruce');
  assert.equal(spruce.instances,180,'180 boreal black-spruce (Unreal seed 2049)');
  const stars=r.batches.find(m=>m.name==='AuroraStars');
  assert.equal(stars.instances,520,'520 sub-arctic stars (Unreal seed 907)');
  const glow=r.groups.find(g=>g.name==='AuroraGlow');
  assert.equal(glow.children,3,'three aurora glow lights pool on the ice');
  for(const m of all){
   if(!m.clearing.overlap)continue;
   assert.ok(m.clearing.min_y>=-0.06,`nothing pierces the ice: ${m.parent}/${m.name} min y ${m.clearing.min_y}`);
  }
  for(const n of ['AuroraPeaks','AuroraSpruce','AuroraStars','AuroraCurtains']){
   const m=all.find(x=>x.name===n);
   assert.ok(!m.clearing.overlap,`${n} stays beyond the clearing`);
  }
  const curtains=all.find(m=>m.name==='AuroraCurtains');
  assert.ok(curtains.min[1]>40,`the aurora dances overhead, not on the ice (min y ${curtains.min[1]})`);
  assert.ok(stars.min[1]>20,'the stars hang in the sky');
 }finally{
  rmSync(probePath,{force:true});
  rmSync(dataPath,{force:true});
 }
});
