// The Big Top Circus (game/venues.ts "big-top-circus") through the Godot arena:
// striped Big Top tent canopy + gilded king-poles, stepped wooden bleachers, carnival bunting
// bulbs, three-ring show-ice shader mode, and three circus ring pedestals/hoops at exact
// Venue.stones coordinates with nothing outside the props piercing the skatable sheet.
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
const CIRCUS=venueById('big-top-circus');

test('arena.gd builds the Big Top Circus and main.gd offers it in free skate',()=>{
 assert.ok(CIRCUS&&CIRCUS.circus&&CIRCUS.outdoor&&CIRCUS.stones?.length===3);
 const arena=['arena.gd','venue_circus.gd'].map(f=>readFileSync(new URL('../scripts/'+f,import.meta.url),'utf8')).join('\n');
 const main=readFileSync(new URL('../scripts/main.gd',import.meta.url),'utf8');
 const shader=readFileSync(new URL('../shaders/ice.gdshader',import.meta.url),'utf8');
 assert.match(arena,/func add_circus\(stones: Array\)/);
 assert.match(arena,/func add_circus_tent\(/);
 assert.match(arena,/func add_circus_bleachers\(/);
 assert.match(arena,/func add_circus_bunting\(/);
 assert.match(arena,/func add_circus_prop\(/);
 assert.match(arena,/elif is_circus:/);
 assert.match(main,/Free skate   \/   The Big Top Circus",func\(\):start_game\("free",0,false,\{"venue":"big-top-circus"\}\)/);
 assert.match(shader,/uniform float circus_mode = 0\.0;/);
 assert.match(shader,/if\(circus_mode>\.5\)\{/);
 assert.match(arena,/set_shader_parameter\("circus_mode",1\.0 if is_circus else 0\.0\)/);
});

const godotBin=process.env.GODOT_BIN||'godot4';
function hasGodot(){
 try{execFileSync(godotBin,['--version'],{stdio:'ignore'});return true;}catch{return false;}
}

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
	var in_rink := false
	for tr in xforms:
		for v in verts:
			var p: Vector3 = tr * v
			if p.x > -28.0 and p.x < 28.0 and p.z > -28.0 and p.z < 28.0 and p.y < 2.0:
				any = true
				min_y = minf(min_y, p.y)
				var q := Vector2(maxf(absf(p.x) - 19.0, 0.0), maxf(absf(p.z) - 19.0, 0.0))
				if q.length() < 9.0:
					in_rink = true
	return {"overlap": any, "in_rink": in_rink, "min_y": min_y if any else null}

func mesh_verts(mesh: Mesh) -> PackedVector3Array:
	if mesh == null or mesh.get_surface_count() == 0:
		return PackedVector3Array()
	return mesh.surface_get_arrays(0)[Mesh.ARRAY_VERTEX]

func collect(node: Node, meshes: Array, names: Array) -> void:
	for child in node.get_children():
		names.append(str(child.name))
		if child is MultiMeshInstance3D:
			pass
		elif child is VisualInstance3D:
			var vi := child as VisualInstance3D
			var gt: Transform3D = vi.global_transform
			var box: Dictionary = aabb_of(vi.get_aabb(), [gt])
			var verts := PackedVector3Array()
			if child is MeshInstance3D:
				verts = mesh_verts((child as MeshInstance3D).mesh)
			var cl: Dictionary = clearing_stats(verts, [gt])
			meshes.append({"name": str(child.name), "parent": str(child.get_parent().name), "min": box["min"], "max": box["max"], "clearing": cl})
		collect(child, meshes, names)

func _initialize() -> void:
	var args := OS.get_cmdline_user_args()
	var data: Array = JSON.parse_string(FileAccess.get_file_as_string(args[0]))
	var arena := RecordingArena.new()
	root.add_child(arena)
	await process_frame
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
		collect(arena.dressing, meshes, names)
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
		var im := arena.ice_material
		var ice := {"river": float(im.get_shader_parameter("river_mode")), "circus": float(im.get_shader_parameter("circus_mode")), "ai": float(im.get_shader_parameter("ai_mode"))}
		report[str(v["id"])] = {"venue_id": arena.venue_id, "boards_hidden": not arena.boards.visible, "slab_hidden": not arena.floor_slab.visible, "ice": ice, "names": names, "meshes": meshes, "batches": batches}
	print("VENUE_PROBE " + JSON.stringify(report))
	quit(0)
`;

test('big-top-circus builds its striped tent, bleachers, bunting, and 3 props headless with clear skating ice',{skip:!hasGodot()&&`no Godot (${godotBin})`,timeout:120000},()=>{
 const probePath=join(tmpdir(),`ew_circus_probe_${process.pid}.gd`);
 const dataPath=join(tmpdir(),`ew_circus_venue_${process.pid}.json`);
 writeFileSync(probePath,PROBE,'utf8');
 writeFileSync(dataPath,JSON.stringify([CIRCUS]),'utf8');
 try{
  const out=execFileSync(godotBin,['--headless','--path',PROJECT_DIR,'--script',probePath,'--',dataPath],{encoding:'utf8',timeout:90000});
  const line=out.split('\n').find(l=>l.startsWith('VENUE_PROBE '));
  assert.ok(line,`expected VENUE_PROBE output, got:\n${out}`);
  const r=JSON.parse(line.slice('VENUE_PROBE '.length))['big-top-circus'];
  assert.equal(r.venue_id,'big-top-circus');
  assert.equal(r.boards_hidden,true);
  assert.equal(r.slab_hidden,true);
  assert.deepEqual(r.ice,{river:0,circus:1,ai:0});
  for(const n of ['CircusApron','CircusRing','CircusTent','BigTopCanopy','CircusBleachers','CircusBunting','CircusGlow','CircusProp0','CircusProp1','CircusProp2'])
   assert.ok(r.names.includes(n),`scenery node ${n} exists under dressing`);
  const all=[...r.meshes,...r.batches];
  for(const m of all){
   if(!m.clearing.overlap)continue;
   if(/^CircusProp\d$/.test(m.parent)){
    assert.ok(m.clearing.min_y>=-0.3,`circus prop roots cleanly (${m.name} min y ${m.clearing.min_y})`);
   }else if(m.parent==='CircusRing'){
    assert.ok(!m.clearing.in_rink,`CircusRing stays outside the rounded skatable sheet (${m.name})`);
   }else{
    assert.ok(false,`unexpected clearing overlap: ${m.parent}/${m.name} min y ${m.clearing.min_y}`);
   }
  }
  CIRCUS.stones.forEach((s,i)=>{
   const parts=r.meshes.filter(m=>m.parent===`CircusProp${i}`);
   assert.ok(parts.length>=5,`circus prop ${i} has pedestal, bands, and hoop/crown`);
   const z=18-s.y;
   const near=parts.some(m=>m.min[0]<=s.x+0.3&&m.max[0]>=s.x-0.3&&m.min[2]<=z+0.3&&m.max[2]>=z-0.3);
   assert.ok(near,`circus prop ${i} stands at stone (${s.x}, ${s.y})`);
   assert.ok(Math.max(...parts.map(m=>m.max[1]))>=s.height*0.9,`circus prop ${i} meets its height`);
  });
 }finally{
  rmSync(probePath,{force:true});
  rmSync(dataPath,{force:true});
 }
});
