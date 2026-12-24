extends RefCounted
## What a playtest needs: which build this is, how smoothly it ran, and the player's answers.
## The report is a file on the player's own disk that they choose to send. Nothing here uses the network,
## and it holds nothing about the person: no name, no path, no career skater's name.

## The questions follow .github/ISSUE_TEMPLATE/play-report.yml, so both routes can be read together.
const CHOICES := [
	{"id":"fell","title":"When you fell, was that you or the game?","options":["(no answer)","Me","The game","Some of both","I never fell"]},
	{"id":"hard","title":"How hard was it to do what you meant to?","options":["(no answer)","Easy","A fair challenge","Hard, but I was improving","Too hard to enjoy"]},
	{"id":"again","title":"Would you play again?","options":["(no answer)","Yes","Maybe","No"]},
]
const TEXTS := [
	{"id":"couldNot","title":"What were you trying to do that you could not?"},
	{"id":"goodTurn","title":"Describe your best moment on the ice, if you had one."},
	{"id":"broken","title":"Did anything look broken, or confuse you?"},
]

var build := {"version":"development","commit":""}
var answers := {}
var modes := {}
var run := {"seconds":0.0,"frames":0,"slowFrames":0,"worstMs":0.0}

func _init() -> void:
	# tools/playtest.mjs writes this beside the executable; a source checkout has none.
	var path := OS.get_executable_path().get_base_dir().path_join("build-info.json")
	if not OS.has_feature("editor") and FileAccess.file_exists(path):
		var info = JSON.parse_string(FileAccess.get_file_as_string(path))
		if info is Dictionary: build = info

func title() -> String:
	return "Playtest %s  ·  %s" % [str(build.get("version","")),str(build.get("commit",""))] if not str(build.get("commit","")).is_empty() else "Development build"

func started(mode: String) -> void:
	modes[mode] = int(modes.get(mode,0))+1

## One drawn frame of play.
func sample(dt: float) -> void:
	run.seconds += dt
	run.frames += 1
	if dt > 1.0/30.0: run.slowFrames += 1
	run.worstMs = maxf(run.worstMs,dt*1000.0)

func report(settings: Dictionary) -> Dictionary:
	var size := DisplayServer.window_get_size()
	return {
		"build": build,
		"answers": answers,
		"modesStarted": modes,
		"settings": settings,
		"performance": {
			"playedSeconds": snappedf(run.seconds,.1),
			"averageFps": snappedf(run.frames/run.seconds,.1) if run.seconds > 0.0 else 0.0,
			"framesOver33ms": run.slowFrames,
			"worstFrameMs": snappedf(run.worstMs,.1),
		},
		"machine": {
			"os": "%s %s" % [OS.get_name(),OS.get_version()],
			"cpu": OS.get_processor_name(),
			"threads": OS.get_processor_count(),
			"gpu": RenderingServer.get_video_adapter_name(),
			"vulkan": RenderingServer.get_video_adapter_api_version(),
			"window": "%dx%d" % [size.x,size.y],
		},
	}
