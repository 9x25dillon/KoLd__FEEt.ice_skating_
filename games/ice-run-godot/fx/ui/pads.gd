extends Node
# Read SDL's normalised gamepad layer; never reconfigure another process or claim absent hardware.
var profiles := ConfigFile.new()
var seats := {"lead":-1,"partner":-2,"coach":-2}
var paused_for_disconnect := false
const FILE := "user://fx-pads.cfg"
const BUTTONS := [JOY_BUTTON_A,JOY_BUTTON_B,JOY_BUTTON_X,JOY_BUTTON_Y,JOY_BUTTON_LEFT_SHOULDER,JOY_BUTTON_RIGHT_SHOULDER,-1,-1,JOY_BUTTON_BACK,JOY_BUTTON_START,JOY_BUTTON_LEFT_STICK,JOY_BUTTON_RIGHT_STICK,JOY_BUTTON_DPAD_UP,JOY_BUTTON_DPAD_DOWN,JOY_BUTTON_DPAD_LEFT,JOY_BUTTON_DPAD_RIGHT,JOY_BUTTON_GUIDE]

func _ready() -> void:
	profiles.load(FILE)

func devices() -> Array:
	var out: Array = []
	for device in Input.get_connected_joypads():
		var info := Input.get_joy_info(device)
		out.append({"device":int(device),"id":Input.get_joy_guid(device),"name":Input.get_joy_name(device),"vendor":int(info.get("vendor_id",0)),"product":int(info.get("product_id",0)),"elite":PadMap.wired_elite(device),"paddles":PadMap.wired_elite(device) and PadMap.paddles_mapped()})
	return out

func settings(device: int) -> Dictionary:
	return profiles.get_value(Input.get_joy_guid(device),"settings",{"deadzone":.14,"outer":.98,"curve":1.35,"triggerDeadzone":.04,"rumble":.65,"centre":[0,0,0,0]})

func save_settings(device: int, value: Dictionary) -> Error:
	profiles.set_value(Input.get_joy_guid(device),"settings",value)
	return profiles.save(FILE)

func sample(device: int) -> Dictionary:
	if device==-1:
		return keyboard()
	if not Input.get_connected_joypads().has(device):
		return {"connected":false,"axes":[0,0,0,0],"buttons":Array(PackedFloat32Array([0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]))}
	var axes: Array = []
	for axis in [JOY_AXIS_LEFT_X,JOY_AXIS_LEFT_Y,JOY_AXIS_RIGHT_X,JOY_AXIS_RIGHT_Y]:
		axes.append(clampf(Input.get_joy_axis(device,axis),-1,1))
	var buttons: Array = []
	for key in BUTTONS:
		buttons.append(1.0 if key>=0 and Input.is_joy_button_pressed(device,key) else 0.0)
	buttons[6] = clampf(Input.get_joy_axis(device,JOY_AXIS_TRIGGER_LEFT),0,1)
	buttons[7] = clampf(Input.get_joy_axis(device,JOY_AXIS_TRIGGER_RIGHT),0,1)
	buttons.append(0.0)
	for key in [JOY_BUTTON_PADDLE1,JOY_BUTTON_PADDLE3,JOY_BUTTON_PADDLE2,JOY_BUTTON_PADDLE4]:
		buttons.append(1.0 if PadMap.wired_elite(device) and PadMap.paddles_mapped() and Input.is_joy_button_pressed(device,key) else 0.0)
	return {"connected":true,"axes":axes,"buttons":buttons,"settings":settings(device)}

func keyboard() -> Dictionary:
	var buttons: Array = []
	buttons.resize(17)
	buttons.fill(0.0)
	for entry in [[0,KEY_SPACE],[1,KEY_B],[2,KEY_X],[3,KEY_Y],[4,KEY_G],[5,KEY_E],[6,KEY_Q],[10,KEY_PERIOD],[12,KEY_UP],[13,KEY_DOWN],[14,KEY_LEFT],[15,KEY_RIGHT]]:
		buttons[int(entry[0])] = 1.0 if Input.is_physical_key_pressed(int(entry[1])) else 0.0
	buttons[7] = .55 if Input.is_physical_key_pressed(KEY_SHIFT) else .0
	return {"connected":true,"axes":[float(Input.is_physical_key_pressed(KEY_D))-float(Input.is_physical_key_pressed(KEY_A)),float(Input.is_physical_key_pressed(KEY_S))-float(Input.is_physical_key_pressed(KEY_W)),0,0],"buttons":buttons}

func assign(choice: Dictionary) -> void:
	for seat in ["lead","partner","coach"]:
		seats[seat] = int(choice.get(seat,-1 if seat=="lead" else -2))

func readings() -> Dictionary:
	var out := {}
	for seat in seats:
		var device := int(seats[seat])
		out[seat] = null if device==-2 else sample(device)
	return out

func missing_player() -> bool:
	for seat in ["lead","partner"]:
		var device := int(seats[seat])
		if device>=0 and not Input.get_connected_joypads().has(device):
			return true
	return false

func buzz(device: int, strength: float = .2) -> void:
	if device>=0 and Input.get_connected_joypads().has(device):
		var amount := float(settings(device).get("rumble",.65))*clampf(strength,0,1)
		Input.start_joy_vibration(device,amount,amount*.5,.08)
