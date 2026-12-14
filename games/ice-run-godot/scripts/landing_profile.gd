extends RefCounted
## How a jump's landing looks, from the sim's own result (state.landed). Presentation only: the
## blades, the body's travel and the call are the sim's; this shapes the arms, the shoulders, the
## chest and the free foot around them for the first second after touchdown.
##   clean      the check-out (kept in skater.gd: arms wide, free leg long behind, chest up)
##   short      under-rotated (q, <, <<) but held: the shoulders arrive behind the hips and snap
##              round, the arms brake out wide and low, the free leg swings round low.
##   two-foot   both blades down: arms out low for balance, the chest over the knees.
##   step-out   the free foot dabs the ice beside the landing one, the arms fling out, the chest
##              pitches forward and comes back up.
##   fall       the sim's fallen pose (skater.gd) takes it from here.
## An under-rotation is its own result: it neither touches a foot down nor falls unless the sim
## also says so (types.ts JumpResult keeps them apart), and here it only shapes the upper body.
## Frames: body space, x her right, y up from the ice, z behind her; arms shoulder-relative.

const CLEAN := 0
const SHORT := 1
const TWO_FOOT := 2
const STEP_OUT := 3
const FALL := 4
const NAMES := ["clean","short","two-foot","step-out","fall"]
## Seconds each response lasts, fading in its last third.
const LENGTH := [1.45,.70,.90,1.05,0.0]

## The outcome a landed result reads as. A fall outranks a step-out, a step-out a two-foot landing,
## and any of those an under-rotation. A hop's two feet are just a hop's, not a two-foot landing.
static func classify(landed: Dictionary, fallen: bool) -> int:
	if fallen or bool(landed.get("fall",false)): return FALL
	if bool(landed.get("stepOut",false)): return STEP_OUT
	var jumped := int(landed.get("kind",-1)) >= 0
	if jumped and bool(landed.get("twoFoot",false)): return TWO_FOOT
	if jumped and (int(landed.get("rotationCall",0)) > 0 or float(landed.get("shortBy",0.0)) > .09): return SHORT
	return CLEAN

static func length(kind: int) -> float:
	return LENGTH[kind] if kind >= 0 and kind < LENGTH.size() else 0.0

## 0..1: in at once, held, eased out over the last third.
static func envelope(kind: int, age: float) -> float:
	var total := length(kind)
	if total <= 0.0 or age < 0.0 or age >= total: return 0.0
	var p := age/total
	return smoothstep(0.0,.05,p)*(1.0-smoothstep(.66,1.0,p))

## Radians on the shoulders: positive times `sense` is behind the jump's rotation, as the Lutz's wind-up is.
static func turn(kind: int, age: float, short_by: float, sense: float) -> float:
	match kind:
		SHORT:
			# Arriving behind by part of what was missing, then the snap round over a quarter second,
			# a little past and back.
			var behind := clampf(short_by,0.0,.5)*TAU*.32
			var snap := 1.0-smoothstep(0.0,.24,age)
			var past := -.10*sin(clampf((age-.18)/.30,0.0,1.0)*PI)
			return sense*(behind*snap+past)
		STEP_OUT:
			return sense*.12*sin(clampf(age/.5,0.0,1.0)*PI)
	return 0.0

## Added to the chest's lift (skater.gd chest_lift): negative pitches her forward over the knees.
static func chest(kind: int, age: float) -> float:
	match kind:
		SHORT: return -.05*(1.0-smoothstep(.1,.5,age))
		TWO_FOOT: return -.07
		STEP_OUT: return -.11*(1.0-smoothstep(.25,.8,age))
	return 0.0

## [elbow, hand] for the arm on `side` (-1 left, +1 right), or [] to leave it to the check-out.
static func arms(kind: int, age: float, side: float, sense: float) -> Array:
	# The arm on the side the jump turned toward (her left for counter-clockwise).
	var lead := side == -sense
	match kind:
		SHORT:
			# Out wide and low, braking: the trailing arm further back.
			if lead: return [Vector3(side*.27,-.10,-.08),Vector3(side*.50,-.16,-.16)]
			return [Vector3(side*.27,-.08,.10),Vector3(side*.50,-.12,.22)]
		TWO_FOOT:
			return [Vector3(side*.26,-.12,-.05),Vector3(side*.46,-.20,-.14)]
		STEP_OUT:
			# Flung: the lead arm up and out, the other thrown forward and low, then settling.
			var fling := 1.0-smoothstep(.35,.9,age)
			var e: Vector3
			var h: Vector3
			if lead:
				e = Vector3(side*.28,.02,.02); h = Vector3(side*.48,.16,.08)
			else:
				e = Vector3(side*.20,-.10,-.20); h = Vector3(side*.26,-.14,-.42)
			return [e.lerp(Vector3(side*.26,-.10,-.04),1.0-fling),h.lerp(Vector3(side*.46,-.16,-.12),1.0-fling)]
	return []

## Where the free ankle goes (body frame, y up from the ice), or null to leave it to the check-out.
## `ankle` is the ankle's height above the ice with the blade on it.
static func free_foot(kind: int, age: float, side: float, sense: float, ankle: float) -> Variant:
	match kind:
		SHORT:
			# Swinging round low from beside her to behind, after the hips.
			var swing := smoothstep(0.0,.4,age)
			return Vector3(side*.26,ankle+.10,.02).lerp(Vector3(side*.16,ankle+.16,.42),swing)
		STEP_OUT:
			# Down onto the ice beside and a little behind the landing foot, a beat, then lifted again.
			var down := smoothstep(.02,.12,age)*(1.0-smoothstep(.42,.62,age))
			return Vector3(side*.24,ankle+.20,.34).lerp(Vector3(side*.22,ankle+.005,.14),down)
	return null

## 0..1, how far the step-out's foot is on the ice: its blade lies flat for it, as a planted one does.
static func touch(kind: int, age: float) -> float:
	if kind != STEP_OUT: return 0.0
	return smoothstep(.06,.12,age)*(1.0-smoothstep(.40,.52,age))
