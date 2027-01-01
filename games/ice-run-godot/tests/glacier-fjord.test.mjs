// The Glacier Fjord (game/venues.ts "glacier-fjord") through the Godot arena: the free-skate
// entry, the calving glacier wall / fjord cliffs / three blue icebergs built under dressing by
// apply_venue(), icebergs at the exact Venue.stones coordinates, and nothing piercing the ice
// inside the 56 m skating clearing. Scenery only: collision stays with the bridge's stones.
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
const FJORD=venueById('glacier-fjord');

test('arena.gd builds the fjord and main.gd offers it in free skate next to the Glacial Tarn',()=>{
 const arena=['arena.gd','venue_fjord.gd'].map(f=>readFileSync(new URL('../scripts/'+f,import.meta.url),'utf8')).join('\n');
 const main=readFileSync(new URL('../scripts/main.gd',import.meta.url),'utf8');
 assert.match(arena,/func add_fjord\(stones: Array\)/);
 assert.match(arena,/func add_fjord_glacier_wall\(/);
 assert.match(arena,/func add_fjord_cliffs\(/);
 assert.match(arena,/func add_fjord_iceberg\(/);
 assert.match(arena,/elif is_fjord:/);
 assert.match(main,/Free skate   \/   The Glacier Fjord",func\(\):start_game\("free",0,false,\{"venue":"glacier-fjord"\}\)/);
 const shader=readFileSync(new URL('../shaders/ice.gdshader',import.meta.url),'utf8');
 assert.match(shader,/uniform float fjord_mode = 0\.0;/);
 assert.match(arena,/set_shader_parameter\("fjord_mode",1.0 if is_fjord else 0.0\)/);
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

test('glacier-fjord builds its scenery headless and nothing pierces the ice',{skip:!hasGodot()&&`no Godot (${godotBin})`,timeout:120000},()=>{
 const probePath=join(tmpdir(),`ew_fjord_probe_${process.pid}.gd`);
 const dataPath=join(tmpdir(),`ew_fjord_venue_${process.pid}.json`);
 writeFileSync(probePath,PROBE,'utf8');
 writeFileSync(dataPath,JSON.stringify([FJORD]),'utf8');
 try{
  const out=execFileSync(godotBin,['--headless','--path',PROJECT_DIR,'--script',probePath,'--',dataPath],{encoding:'utf8',timeout:90000});
  const line=out.split('\n').find(l=>l.startsWith('VENUE_PROBE '));
  assert.ok(line,`expected VENUE_PROBE output, got:\n${out}`);
  const r=JSON.parse(line.slice('VENUE_PROBE '.length))['glacier-fjord'];
  assert.equal(r.venue_id,'glacier-fjord');
  assert.equal(r.boards_hidden,true,'no rink boards on natural fjord ice');
  assert.equal(r.slab_hidden,true,'no floor slab under the fjord sheet');
  assert.deepEqual(r.sheet,[640,300],'the wide natural-ice sheet, like the frozen river');
  assert.deepEqual(r.ice,{river:1,tarn:1,fjord:1,aurora:0,depth:3.4},'fjord wears the sea-ice mode over 3.4 m tidewater');
  for(const n of ['GlacierWall','FjordCliffs','Iceberg0','Iceberg1','Iceberg2'])
   assert.ok(r.names.includes(n),`scenery node ${n} exists under dressing`);
  const all=[...r.meshes,...r.batches];
  const wall=r.batches.filter(m=>m.parent==='GlacierWall');
  assert.ok(wall.length>=5,'glacier wall batches built');
  for(const m of wall) assert.ok(!m.clearing.overlap,'the glacier wall stays beyond the clearing');
  const cliffs=r.meshes.filter(m=>m.name==='FjordCliffs');
  assert.equal(cliffs.length,1);
  assert.ok(!cliffs[0].clearing.overlap,'the fjord cliffs stay beyond the clearing');
  for(const m of all){
   if(!m.clearing.overlap)continue;
   if(/^Iceberg\d$/.test(m.parent)){
    assert.ok(m.clearing.min_y>=-0.4,`iceberg roots no deeper than the boulder convention (${m.name} min y ${m.clearing.min_y})`);
   }else{
    assert.ok(m.clearing.min_y>=-0.06,`nothing pierces the ice: ${m.parent}/${m.name} min y ${m.clearing.min_y}`);
   }
  }
  FJORD.stones.forEach((s,i)=>{
   const parts=r.meshes.filter(m=>m.parent===`Iceberg${i}`);
   assert.ok(parts.length>=4,`iceberg ${i} has collar, spire, spur and snow shelf`);
   const z=18-s.y;
   const near=parts.some(m=>m.min[0]<=s.x+0.3&&m.max[0]>=s.x-0.3&&m.min[2]<=z+0.3&&m.max[2]>=z-0.3);
   assert.ok(near,`iceberg ${i} stands at stone (${s.x}, ${s.y})`);
   assert.ok(Math.max(...parts.map(m=>m.max[1]))>=s.height*0.9,`iceberg ${i} stands at least its stone height`);
  });
 }finally{
  rmSync(probePath,{force:true});
  rmSync(dataPath,{force:true});
 }
});
