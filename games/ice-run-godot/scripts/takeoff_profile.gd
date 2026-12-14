extends RefCounted
## Six jump takeoffs that read differently: presentation only, nothing here reaches the sim.
##
## The sim names a jump only as the blade leaves (sim/jump.ts, J.kind at TAKEOFF). During the load this
## file makes the same call early from what the frame already carries: the support foot, its blade's
## direction (edge code), the sign of the load's setup integral and the toe pick. The sim reads a clockwise
## jump off the mirrored table (jumpDirMode 1), but which way a jump will turn is only known as the blade
## leaves, and the entry edge's own turn is no guide: a Lutz turns against it. So the mirror follows the
## skater's habit, the way their last jump turned (counter-clockwise until one is seen). Ambiguous pairs
## read as the edge jump until the pick strikes (Lo before T, S before F).
##
## Poses are artist-authored from reference footage, not measured. Body frame: x her right, y up,
## z behind her. Arm targets are shoulder-relative; free-foot targets are body-frame ankle positions.

const NONE := -1
const T := 0
const S := 1
const LO := 2
const F := 3
const LZ := 4
const A := 5
const NAMES := ["T","S","Lo","F","Lz","A"]
const IDEAL_LOAD := .30
const SETUP_FLAT := .15
const EDGE_CODE_NONE := 255
# data/jump-definitions.csv, as sim/jump.ts JUMP_DEFS: [foot (0 left), side (1 inside, 2 outside), dir (1 fwd, 2 back), toe]
const DEFS := [[1,2,2,true],[0,1,2,false],[1,2,2,false],[0,1,2,true],[0,2,2,true],[0,2,1,false]]

static func identify(foot: int, dir: int, side: int, toe: bool) -> int:
	for k in DEFS.size():
		var d: Array = DEFS[k]
		if int(d[0])==foot and int(d[1])==side and int(d[2])==dir and bool(d[3])==toe:
			return k
	return NONE

## The way a jump in the air is turning (+1 counter-clockwise), or `habit` before a takeoff has said.
static func sense_of(state: Dictionary, habit: float) -> float:
	var jump = state.get("jump")
	if jump is Dictionary and int(jump.get("phase",0))==2 and jump.get("rotDir") != null:
		return -1.0 if float(jump.rotDir)<0.0 else 1.0
	return -1.0 if habit<0.0 else 1.0

## The jump this load is becoming, or NONE outside a load or when the entry fits no jump.
static func candidate(state: Dictionary, habit: float) -> int:
	var jump = state.get("jump")
	if not jump is Dictionary or int(jump.get("phase",0))!=1:
		return NONE
	var foot := int(state.get("supportFoot",-1))
	var blades = state.get("blade")
	if foot<0 or foot>1 or not blades is Array or blades.size()<2 or not blades[foot] is Dictionary:
		return NONE
	var code := int(blades[foot].get("code",EDGE_CODE_NONE))
	if code==EDGE_CODE_NONE:
		return NONE
	var dir := (code>>1)&3
	var held := maxf(float(jump.get("t",0.0)),1.0/120.0)
	var mean := float(jump.get("setup",0.0))/held
	# A load too flat to say falls back on the blade's own tilt, as the sim's outsideness() does.
	var tilt := float(blades[foot].get("tilt",0.0))
	var leaning := mean if absf(mean)>=SETUP_FLAT else (tilt if foot==0 else -tilt)
	var side := 2 if leaning>=0.0 else 1
	var toe := bool(jump.get("toeInLoad",false))
	var mirrored_foot := 1-foot if habit<0.0 else foot
	var kind := identify(mirrored_foot,dir,side,toe)
	# Only one jump leaves a left back outside edge (the Lutz): say so before the pick, once the edge is clear.
	if kind==NONE and not toe and absf(mean)>=SETUP_FLAT:
		kind = identify(mirrored_foot,dir,side,true)
	return kind

## 0..1 through the load, against the sim's ideal load time.
static func progress(state: Dictionary) -> float:
	var jump = state.get("jump")
	if not jump is Dictionary:
		return 0.0
	return clampf(float(jump.get("t",0.0))/IDEAL_LOAD,0.0,1.0)

## Radians added to the shoulder line's turn (positive: her right shoulder back).
## Positive times sense holds the shoulders against the coming rotation.
static func counter(kind: int, p: float, sense: float) -> float:
	match kind:
		LZ: return .42*sense*(1.0-smoothstep(.82,1.0,p))
		F: return .14*sense*(1.0-smoothstep(.5,1.0,p))
		T: return .10*sense*(1.0-p)
		S: return -.20*sense*smoothstep(.3,1.0,p)
		LO: return -.10*sense*p
		A: return .22*sense*(1.0-smoothstep(.5,1.0,p))
	return 0.0

## [elbow, hand] shoulder-relative targets for the arm on `side` (-1 left, +1 right).
static func arms(kind: int, p: float, side: float, sense: float) -> Array:
	# The lead arm is the one on the side the jump turns toward: her left for a counter-clockwise jump.
	var lead := side==-sense
	var e := Vector3(side*.22,-.17,-.04)
	var h := Vector3(side*.37,-.24,-.18)
	match kind:
		LZ:
			# Held long: the lead arm reaching ahead and across, the other back along the tracing.
			if lead:
				e = Vector3(side*.14,-.05,-.26); h = Vector3(side*.06,-.02,-.52)
			else:
				e = Vector3(side*.20,-.08,.22); h = Vector3(side*.30,-.05,.46)
			var wrap := smoothstep(.8,1.0,p)
			e = e.lerp(Vector3(side*.18,-.12,-.18),wrap); h = h.lerp(Vector3(-side*.02,-.10,-.30),wrap)
		F:
			if lead:
				e = Vector3(side*.20,-.08,-.20); h = Vector3(side*.25,-.05,-.42)
			else:
				e = Vector3(side*.25,-.10,.05); h = Vector3(side*.45,-.08,.10)
			var square := smoothstep(.6,1.0,p)
			e = e.lerp(Vector3(side*.20,-.12,-.14),square); h = h.lerp(Vector3(side*.12,-.12,-.32),square)
		T:
			# Compact: both arms low and a little ahead, ready to snap in.
			e = Vector3(side*.20,-.15,-.12); h = Vector3(side*.25,-.20,-.32)
		S:
			# The arms sweep round with the free leg.
			var a_e := Vector3(side*.18,-.08,-.24) if lead else Vector3(side*.22,-.08,.20)
			var a_h := Vector3(side*.12,-.05,-.48) if lead else Vector3(side*.34,-.06,.40)
			var sweep := smoothstep(.2,1.0,p)
			e = a_e.lerp(Vector3(side*.16,-.10,-.24),sweep); h = a_h.lerp(Vector3(side*.08,-.06,-.46),sweep)
		LO:
			# From a wide check, drawing in.
			var draw := smoothstep(.3,1.0,p)
			e = Vector3(side*.30,-.05,.02).lerp(Vector3(side*.18,-.12,-.15),draw)
			h = Vector3(side*.55,-.05,.0).lerp(Vector3(side*.14,-.12,-.35),draw)
		A:
			# Both arms back and low, then swung through, forward and up, with the knee drive.
			var swing := smoothstep(.45,1.0,p)
			e = Vector3(side*.18,-.20,.15).lerp(Vector3(side*.18,.0,-.22),swing)
			h = Vector3(side*.25,-.35,.35).lerp(Vector3(side*.15,.12,-.45),swing)
	return [e,h]

## Body-frame ankle target for the free foot (on `side`) through the load.
static func free_foot(kind: int, p: float, side: float) -> Vector3:
	match kind:
		T: return Vector3(side*.06,.20,.55).lerp(Vector3(0,.12,.78),smoothstep(.4,1.0,p))
		LZ: return Vector3(side*.04,.22,.65).lerp(Vector3(-side*.02,.12,.90),smoothstep(.4,1.0,p))
		F: return Vector3(side*.08,.22,.55).lerp(Vector3(side*.02,.12,.80),smoothstep(.4,1.0,p))
		S:
			# Behind, round the side, and through to the front: the Salchow's swing.
			var behind := Vector3(side*.10,.22,.50)
			var beside := Vector3(side*.42,.28,.05)
			var ahead := Vector3(side*.18,.34,-.35)
			return behind.lerp(beside,smoothstep(0.0,.55,p)) if p<.55 else beside.lerp(ahead,smoothstep(.55,1.0,p))
		LO: return Vector3(side*.08,.18,.15).lerp(Vector3(-side*.04,.16,-.08),smoothstep(.2,.9,p))
		A: return Vector3(side*.10,.20,.30).lerp(Vector3(side*.08,.52,-.30),smoothstep(.45,1.0,p))
	return Vector3(side*.11,.21,.38)

## Whether a load already read as `held` may now read as `now`. Once called, a load keeps its call
## except for the pick turning an edge jump into its toe twin (Lo to T, S to F): a blade lifting off
## the ice can tilt for a tick or two and must not flash another jump's shape.
static func may_become(held: int, now: int) -> bool:
	if held == NONE or held == now:
		return true
	return (held == LO and now == T) or (held == S and now == F)
