extends Node3D
# The kiss-and-cry after a career program (game/kisscry.ts): the skater and her
# coach Mara Ellison (game/story.ts COACH) on the bench in front of the board,
# waiting for the marks, then their reaction, then a wave, before the podium.
# Each clip of result.kissAndCry.sequence (and coachSequence) arrives baked
# (motionTrack) and plays for its seconds; `finished` turns true when the last
# one has. Presentation only.
const Skater = preload("res://scripts/skater.gd")
const COACH_MODEL := "res://assets/generated/coach-mara.glb"
# Facing +Z toward the camera, the skater's left is +X (ceremony.ts kc.listen: "coach on her left").
const SKATER_X := -.32
const COACH_X := .34
# Hair tint only; Mara's Coach jacket and Trouser wool are not costume slots, so she stays in rink attire.
const COACH_SKIN := {"hair": "4a3528"}
var skater: Node3D
var coach: Node3D
var sequence: Array = []
var coach_sequence: Array = []
var tracks := {}
var clock := 0.0
var playing := -1
var coach_playing := -1
var total := 0.0
var running := false
var finished := false

func _ready() -> void:
	# The bench: dark, padded, wide enough for a skater and a coach.
	var bench := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = Vector3(1.7,.42,.5)
	bench.mesh = mesh
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color("1f2a3a")
	mat.roughness = .7
	bench.material_override = mat
	# Under their pelvises: they face the camera (+Z), so their backs, and the bench, are toward -Z.
	bench.position = Vector3(0,.21,-.14)
	add_child(bench)
	# The board behind it, with its name.
	var board := MeshInstance3D.new()
	var board_mesh := BoxMesh.new()
	board_mesh.size = Vector3(2.8,1.6,.06)
	board.mesh = board_mesh
	var board_mat := StandardMaterial3D.new()
	board_mat.albedo_color = Color("2b3d5c")
	board_mat.roughness = .5
	board.material_override = board_mat
	board.position = Vector3(0,.8,-.75)
	add_child(board)
	var title := Label3D.new()
	title.text = "KISS & CRY"
	title.font_size = 120
	title.pixel_size = .0026
	title.modulate = Color("e9eef6")
	title.position = Vector3(0,1.35,-.715)
	add_child(title)
	visible = false

# Seats the skater (`model`, `costume`) and coach Mara, and starts the sequence. Returns the clip ids to bake.
func present(model: String, costume: Dictionary, kc: Dictionary) -> Array:
	clear()
	var seq_val = kc.get("sequence",[])
	sequence = seq_val if seq_val is Array else []
	var coach_val = kc.get("coachSequence",[])
	coach_sequence = coach_val if coach_val is Array else []
	total = 0.0
	for x in sequence: total += float(x.seconds)
	skater = Skater.new()
	skater.model_path = model
	add_child(skater)
	skater.effects_active = false
	skater.apply_skin(costume)
	var has_coach := ResourceLoader.exists(COACH_MODEL)
	skater.position = Vector3(SKATER_X if has_coach else 0.0, 0.0, 0.0)
	skater.rotation.y = PI + (.06 if has_coach else 0.0)
	if has_coach:
		coach = Skater.new()
		coach.model_path = COACH_MODEL
		add_child(coach)
		coach.effects_active = false
		coach.apply_skin(COACH_SKIN)
		coach.position = Vector3(COACH_X, 0.0, 0.0)
		coach.rotation.y = PI - .14
	visible = true
	running = true
	var ids: Array = []
	for x in sequence:
		if not ids.has(str(x.clip)): ids.append(str(x.clip))
	if coach:
		for x in coach_sequence:
			if not ids.has(str(x.clip)): ids.append(str(x.clip))
	return ids

func play_track(track: Dictionary) -> void:
	# Every baked clip reaches here, the podium's too (main.gd routes motionTrack to both), so keep
	# only this sequence's own, and only while it runs: a cleared bench must stay empty.
	var id := str(track.get("id",""))
	var wanted := sequence.any(func(x): return str(x.clip) == id) or (coach != null and coach_sequence.any(func(x): return str(x.clip) == id))
	if not running or not wanted:
		return
	# A clip that was due before its track arrived starts as soon as _process sees it.
	tracks[id] = track

func _process(dt: float) -> void:
	if not running:
		return
	clock += dt
	var at := 0.0
	var active := false
	for i in sequence.size():
		at += float(sequence[i].seconds)
		if clock < at:
			if i != playing and tracks.has(str(sequence[i].clip)):
				playing = i
				skater.play_track(tracks[str(sequence[i].clip)])
			active = true
			break
	if coach and not coach_sequence.is_empty():
		var coach_at := 0.0
		for i in coach_sequence.size():
			coach_at += float(coach_sequence[i].seconds)
			if clock < coach_at:
				if i != coach_playing and tracks.has(str(coach_sequence[i].clip)):
					coach_playing = i
					coach.play_track(tracks[str(coach_sequence[i].clip)])
				break
	if active:
		return
	running = false
	finished = true

func clear() -> void:
	if skater:
		skater.queue_free()
		skater = null
	if coach:
		coach.queue_free()
		coach = null
	sequence = []
	coach_sequence = []
	tracks.clear()
	clock = 0.0
	playing = -1
	coach_playing = -1
	running = false
	finished = false
	visible = false
