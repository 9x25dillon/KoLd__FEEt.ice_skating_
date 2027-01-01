// The Obsidian Caldera (game/venues.ts "obsidian-caldera") through the Godot arena:
// hexagonal basalt organ-pipe cliffs, caldera peaks, distant magma fissures, three hexagonal
// basalt spires at exact Venue.stones coordinates, obsidian mirror-ice shader mode, and
// nothing outside the spires piercing the 56 m skating clearing. Keeps all 12 prior venues intact.
import './own-saves.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {VENUES,venueById} from '../runtime/game/venues.js';

const PROJECT_DIR=fileURLToPath(new URL('..',import.meta.url));
const CALDERA=venueById('obsidian-caldera');

test('arena.gd builds the obsidian caldera while keeping all prior venues intact',()=>{
 assert.equal(VENUES.length,15,'all 12 prior venues stay intact plus caldera, circus, and AI on Ice');
 for(const id of ['dawn-practice','club','grand-prix','championship','outdoor-night','frozen-river','alpine-tarn','water-treatment','gala','silicon-bus','glacier-fjord','aurora-lake','obsidian-caldera','big-top-circus','ai-on-ice'])
  assert.ok(venueById(id),`venue ${id} remains in the catalogue`);
 assert.ok(CALDERA&&CALDERA.caldera&&CALDERA.outdoor&&CALDERA.stones?.length===3);
 const arena=['arena.gd','venue_caldera.gd'].map(f=>readFileSync(new URL('../scripts/'+f,import.meta.url),'utf8')).join('\n');
 assert.match(arena,/func add_caldera\(stones: Array\)/);
 assert.match(arena,/func add_caldera_columns\(/);
 assert.match(arena,/func add_caldera_peaks\(/);
 assert.match(arena,/func add_caldera_fissures\(/);
 assert.match(arena,/func add_caldera_spire\(/);
 assert.match(arena,/elif is_caldera:/);
 const main=readFileSync(new URL('../scripts/main.gd',import.meta.url),'utf8');
 assert.match(main,/Free skate   \/   The Obsidian Caldera",func\(\):start_game\("free",0,false,\{"venue":"obsidian-caldera"\}\)/);
 const shader=readFileSync(new URL('../shaders/ice.gdshader',import.meta.url),'utf8');
 assert.match(shader,/uniform float caldera_mode = 0\.0;/);
 assert.match(shader,/if\(caldera_mode>\.5\)\{/);
 assert.match(arena,/set_shader_parameter\("caldera_mode",1\.0 if is_caldera else 0\.0\)/);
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

func collect(node: Node, meshes: Array, names: Array, groups: Array) -> void:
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
		elif child is Node3D:
			groups.append({"name": str(child.name), "children": child.get_child_count()})
		collect(child, meshes, names, groups)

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
		var ice := {"river": float(im.get_shader_parameter("river_mode")), "circuit": float(im.get_shader_parameter("circuit_mode")), "caldera": float(im.get_shader_parameter("caldera_mode")), "stones": int(im.get_shader_parameter("stone_count"))}
		report[str(v["id"])] = {"venue_id": arena.venue_id, "boards_hidden": not arena.boards.visible, "slab_hidden": not arena.floor_slab.visible, "sheet": [sheet.x, sheet.y], "ice": ice, "names": names, "groups": groups, "meshes": meshes, "batches": batches}
	print("VENUE_PROBE " + JSON.stringify(report))
	quit(0)
`;

test('obsidian-caldera builds its volcanic crater scenery headless and nothing outside the spires pierces the ice',{skip:!hasGodot()&&`no Godot (${godotBin})`,timeout:120000},()=>{
 const probePath=join(tmpdir(),`ew_caldera_probe_${process.pid}.gd`);
 const dataPath=join(tmpdir(),`ew_caldera_venue_${process.pid}.json`);
 writeFileSync(probePath,PROBE,'utf8');
 writeFileSync(dataPath,JSON.stringify([CALDERA]),'utf8');
 try{
  const out=execFileSync(godotBin,['--headless','--path',PROJECT_DIR,'--script',probePath,'--',dataPath],{encoding:'utf8',timeout:90000});
  const line=out.split('\n').find(l=>l.startsWith('VENUE_PROBE '));
  assert.ok(line,`expected VENUE_PROBE output, got:\n${out}`);
  const r=JSON.parse(line.slice('VENUE_PROBE '.length))['obsidian-caldera'];
  assert.equal(r.venue_id,'obsidian-caldera');
  assert.equal(r.boards_hidden,true,'no rink boards on caldera crater ice');
  assert.equal(r.slab_hidden,true,'no floor slab under caldera ice');
  assert.deepEqual(r.sheet,[56,56],'56 m obsidian clearing framed by basalt apron');
  assert.deepEqual(r.ice,{river:0,circuit:0,caldera:1,stones:3},'caldera shader mode active with 3 spire halos');
  for(const n of ['CalderaApron','CalderaShore','BasaltColumns','CalderaPeaks','LavaFissures','CalderaGlow','BasaltSpire0','BasaltSpire1','BasaltSpire2'])
   assert.ok(r.names.includes(n),`scenery node ${n} exists under dressing`);
  const all=[...r.meshes,...r.batches];
  const cols=r.batches.filter(m=>m.parent==='BasaltColumns');
  assert.equal(cols.length,3,'obsidian, basalt, and frost-cap hexagonal column batches built');
  for(const m of cols) assert.ok(!m.clearing.overlap,'hexagonal basalt columns stay outside the skating clearing');
  const peaks=r.meshes.filter(m=>m.name==='CalderaPeaks');
  assert.equal(peaks.length,1);
  assert.ok(!peaks[0].clearing.overlap,'caldera peaks stay outside the skating clearing');
  const fissures=r.meshes.filter(m=>m.parent==='LavaFissures');
  assert.equal(fissures.length,16,'8 magma fissures (outer glow + molten core)');
  for(const m of fissures) assert.ok(!m.clearing.overlap,'lava fissures stay recessed in the outer crater wall');
  for(const m of all){
   if(!m.clearing.overlap)continue;
   if(/^BasaltSpire\d$/.test(m.parent)){
    assert.ok(m.clearing.min_y>=-0.4,`basalt spire roots cleanly (${m.name} min y ${m.clearing.min_y})`);
   }else if(m.parent==='CalderaShore'){
    assert.ok(!m.clearing.in_rink,`CalderaShore stays outside the rounded skatable sheet (${m.name})`);
    assert.ok(m.clearing.min_y>=-0.06,`CalderaShore sits flush on the apron (min y ${m.clearing.min_y})`);
   }else{
    assert.ok(false,`non-spire scenery ${m.parent}/${m.name} intruded into clearing (min y ${m.clearing.min_y})`);
   }
  }
  CALDERA.stones.forEach((s,i)=>{
   const parts=r.meshes.filter(m=>m.parent===`BasaltSpire${i}`);
   assert.ok(parts.length>=5,`basalt spire ${i} has collar, main column, cap, companion spur, and shelf`);
   const z=18-s.y;
   const near=parts.some(m=>m.min[0]<=s.x+0.3&&m.max[0]>=s.x-0.3&&m.min[2]<=z+0.3&&m.max[2]>=z-0.3);
   assert.ok(near,`basalt spire ${i} stands at stone (${s.x}, ${s.y})`);
   assert.ok(Math.max(...parts.map(m=>m.max[1]))>=s.height*0.95,`basalt spire ${i} stands at least its stone height`);
  });
 }finally{
  rmSync(probePath,{force:true});
  rmSync(dataPath,{force:true});
 }
});
