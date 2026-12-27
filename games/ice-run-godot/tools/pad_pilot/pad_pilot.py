#!/usr/bin/env python3
"""EDGEWORK controller acceptance driver: a pad the game cannot tell from a real one.

    python3 -I pad_pilot.py [--virtual] [options] [-- extra args for the GDScript]
    python3 -I pad_pilot.py --real /dev/input/eventN [options]

--virtual (default) creates a gamepad on /dev/uinput (python-evdev), shaped like the Linux xpad
driver shapes a wired Xbox pad: sticks +-32767 (Y down-positive), triggers ABS_Z/ABS_RZ 0..1023,
D-pad as HAT0, face/shoulder/menu buttons, the four Elite paddles BTN_GRIPL/GRIPR/GRIPL2/GRIPR2
(0x224-0x227) and FF_RUMBLE. Its identity defaults to a wired Xbox One S pad (045e:02ea v0301)
because every virtual run sets SDL_GAMECONTROLLER_IGNORE_DEVICES=0x045e/0x0b00, so a real wired
Elite 2 on the same machine stays invisible to the game (and so would a virtual pad with the
Elite's own identity; --allow-elite-identity drops the hint only when no real 045e:0b00 is
attached).

--real <event-node> writes input_event structs into an existing evdev node instead (the owner's
pad). unplug/plug cannot be done by software there and force feedback is not observable, so the
acceptance script SKIPs those checks in that mode.

The driver launches Godot (headless by default, --window for a visible run that also saves
screenshots) with the acceptance script (default res://tests/pad_acceptance.gd) and:
  - sets XDG_DATA_HOME to <save-dir>/xdg, a fresh folder kept for the relaunch phase, so the
    owner's preferences and career are never touched;
  - in virtual runs, sets SDL_GAMECONTROLLER_IGNORE_DEVICES and, to hide every pad without the
    virtual one's vendor and product id, SDL_GAMECONTROLLER_IGNORE_DEVICES_EXCEPT;
  - sets SDL_GAMECONTROLLERCONFIG: the same
    mapping scripts/pad_map.gd would apply (its ELITE_MAPPING, read from the file) for this pad's
    SDL GUID, so the paddles are exposed separately as JOY_BUTTON_PADDLE1..4;
  - reads Godot's stdout line by line. A line "PAD <command>" is run on the pad at once (in order,
    on a command thread); every other line is echoed;
  - answers the kernel's force-feedback uploads (a uinput device must, or the game's rumble call
    blocks) and appends every upload/erase/play the game sends, with wall-clock timestamps, to a
    JSONL file whose path the script gets as PAD_PILOT_FF_LOG.

PAD commands:
  press <BTN> | release <BTN> | tap <BTN> [ms]      e.g. press BTN_SOUTH, tap BTN_START 90
  abs <ABS> <value>                                  e.g. abs ABS_RZ 512, abs ABS_HAT0Y 1
  hat up|down|left|right [ms]                        a D-pad tap
  unplug | plug                                      destroy / recreate the virtual device
  sleep <ms>                                         delay the commands after it
  reset                                              release every button, centre every axis
  mark <text>                                        a line in the FF log, for the script

Phases: "main" runs checklist steps 1-7 and ends by choosing Quit; "relaunch" starts the game
again on the same save and checks what persisted. --phase all (default) runs both.
Exit code: Godot's exit code (first non-zero phase). 124 when a phase times out; 3 when Godot
exits 0 without printing its SUMMARY line (an incomplete run is never a pass).
"""
import argparse
import json
import os
import queue
import re
import select
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
GAME_ROOT = os.path.normpath(os.path.join(HERE, "..", ".."))
DEFAULT_SCRIPT = "res://tests/pad_acceptance.gd"
REAL_ELITE_HINT = "0x045e/0x0b00"
REAL_ELITE_ID = (0x045E, 0x0B00)

# Linux input codes (linux/input-event-codes.h), so --real needs no python-evdev.
EV_SYN, EV_KEY, EV_ABS, EV_FF, EV_UINPUT = 0x00, 0x01, 0x03, 0x15, 0x0101
SYN_REPORT = 0
UI_FF_UPLOAD, UI_FF_ERASE = 1, 2
CODES = {
    "BTN_SOUTH": 0x130, "BTN_A": 0x130, "BTN_EAST": 0x131, "BTN_B": 0x131,
    "BTN_NORTH": 0x133, "BTN_X": 0x133, "BTN_WEST": 0x134, "BTN_Y": 0x134,
    "BTN_TL": 0x136, "BTN_TR": 0x137, "BTN_SELECT": 0x13A, "BTN_START": 0x13B,
    "BTN_MODE": 0x13C, "BTN_THUMBL": 0x13D, "BTN_THUMBR": 0x13E,
    "BTN_GRIPL": 0x224, "BTN_GRIPR": 0x225, "BTN_GRIPL2": 0x226, "BTN_GRIPR2": 0x227,
    "ABS_X": 0x00, "ABS_Y": 0x01, "ABS_Z": 0x02, "ABS_RX": 0x03, "ABS_RY": 0x04, "ABS_RZ": 0x05,
    "ABS_HAT0X": 0x10, "ABS_HAT0Y": 0x11,
}
KEYS = ["BTN_SOUTH", "BTN_EAST", "BTN_NORTH", "BTN_WEST", "BTN_TL", "BTN_TR", "BTN_SELECT",
        "BTN_START", "BTN_MODE", "BTN_THUMBL", "BTN_THUMBR",
        "BTN_GRIPL", "BTN_GRIPR", "BTN_GRIPL2", "BTN_GRIPR2"]
AXES = ["ABS_X", "ABS_Y", "ABS_Z", "ABS_RX", "ABS_RY", "ABS_RZ", "ABS_HAT0X", "ABS_HAT0Y"]
HATS = {"up": ("ABS_HAT0Y", -1), "down": ("ABS_HAT0Y", 1), "left": ("ABS_HAT0X", -1), "right": ("ABS_HAT0X", 1)}
IDENTITIES = {
    "one-s": dict(vid=0x045E, pid=0x02EA, ver=0x0301, name="Microsoft X-Box One S pad"),
    "elite2": dict(vid=0x045E, pid=0x0B00, ver=0x0517, name="Microsoft X-Box One Elite 2 pad"),
}


def code_of(name):
    if name in CODES:
        return CODES[name]
    raise ValueError("unknown code " + name)


# ---- SDL's view of the pad -------------------------------------------------------------------

def sdl_crc16(data, crc=0):
    """SDL_crc16 (CRC-16/ARC, reflected 0xA001): SDL folds the device name into its GUID with it."""
    for byte in data:
        r = (crc ^ byte) & 0xFF
        c = 0
        for _ in range(8):
            c = (0xA001 if (c ^ r) & 1 else 0) ^ (c >> 1)
            r >>= 1
        crc = c ^ (crc >> 8)
    return crc


def sdl_guid(bus, vid, pid, ver, name, with_crc=True):
    """SDL_CreateJoystickGUID for a Linux evdev pad: bus, crc16(name), vendor, 0, product, 0, version, 0, 0."""
    crc = sdl_crc16(name.encode()) if with_crc else 0
    return struct.pack("<HHHHHHHBB", bus, crc, vid, 0, pid, 0, ver, 0, 0).hex()


def pad_map_mapping(game_root):
    """ELITE_MAPPING as scripts/pad_map.gd has it, read from the file so the two never drift apart."""
    text = open(os.path.join(game_root, "scripts", "pad_map.gd"), encoding="utf-8").read()
    m = re.search(r'const ELITE_MAPPING := "([^"]+)"', text)
    if not m:
        raise RuntimeError("ELITE_MAPPING not found in scripts/pad_map.gd")
    return m.group(1)


def sdl_config(identity, game_root):
    """What PadMap.relaunch_for_paddles() appends for this pad: "<guid>,<name>,<ELITE_MAPPING>".
    pad_map.gd uses the GUID Godot reports, CRC included; a CRC-less twin follows so a name that
    SDL reads differently still gets the mapping (SDL prefers the exact-CRC line when both match)."""
    mapping = pad_map_mapping(game_root)
    label = identity["name"].replace(",", " ")
    exact = sdl_guid(identity.get("bus", 3), identity["vid"], identity["pid"], identity["ver"], identity["name"])
    loose = sdl_guid(identity.get("bus", 3), identity["vid"], identity["pid"], identity["ver"], identity["name"], with_crc=False)
    return exact, "\n".join([f"{exact},{label},{mapping}", f"{loose},{label},{mapping}"])


# ---- logging ---------------------------------------------------------------------------------

class Log:
    """The driver's log: everything echoed to a file; FF and pad events also to a JSONL file."""

    def __init__(self, log_path, ff_path, quiet_pad=True):
        self.lock = threading.Lock()
        self.file = open(log_path, "a", buffering=1, encoding="utf-8") if log_path else None
        self.ff = open(ff_path, "a", buffering=1, encoding="utf-8")
        self.quiet_pad = quiet_pad

    def line(self, text, echo=True):
        with self.lock:
            if self.file:
                self.file.write(text + "\n")
            if echo:
                sys.stdout.write(text + "\n")
                sys.stdout.flush()

    def event(self, kind, echo=False, **fields):
        fields.update(t=round(time.time(), 4), kind=kind)
        text = json.dumps(fields)
        with self.lock:
            self.ff.write(text + "\n")
            self.ff.flush()
            if self.file:
                self.file.write("[pad_pilot] " + text + "\n")
            if echo:
                sys.stdout.write("[pad_pilot] " + text + "\n")
                sys.stdout.flush()


# ---- the pads --------------------------------------------------------------------------------

class VirtualPad:
    """A uinput gamepad (python-evdev). Thread-safe: commands write events while the FF thread
    answers the kernel's force-feedback requests."""

    def __init__(self, identity, log):
        from evdev import UInput, AbsInfo, ecodes  # python-evdev; imported here so --real needs none
        self.UInput, self.ecodes = UInput, ecodes
        stick = AbsInfo(value=0, min=-32768, max=32767, fuzz=16, flat=128, resolution=0)
        trig = AbsInfo(value=0, min=0, max=1023, fuzz=0, flat=0, resolution=0)
        hat = AbsInfo(value=0, min=-1, max=1, fuzz=0, flat=0, resolution=0)
        info = {"ABS_X": stick, "ABS_Y": stick, "ABS_Z": trig, "ABS_RX": stick, "ABS_RY": stick,
                "ABS_RZ": trig, "ABS_HAT0X": hat, "ABS_HAT0Y": hat}
        self.caps = {EV_KEY: [CODES[k] for k in KEYS],
                     EV_ABS: [(CODES[a], info[a]) for a in AXES],
                     EV_FF: [ecodes.FF_RUMBLE]}
        self.identity = identity
        self.log = log
        self.lock = threading.RLock()
        self.dev = None
        self.stop = threading.Event()
        self.ff_thread = threading.Thread(target=self._ff_loop, name="ff", daemon=True)

    def start(self):
        self.plug()
        self.ff_thread.start()

    def plug(self):
        with self.lock:
            if self.dev is None:
                i = self.identity
                self.dev = self.UInput(self.caps, name=i["name"], vendor=i["vid"], product=i["pid"],
                                       version=i["ver"], bustype=0x03, max_effects=16)
                self.log.event("plug", echo=True, devnode=self.dev.devnode, name=i["name"],
                               id="%04x:%04x v%04x" % (i["vid"], i["pid"], i["ver"]))

    def unplug(self):
        with self.lock:
            if self.dev is not None:
                self.dev.close()
                self.dev = None
                self.log.event("unplug", echo=True)

    def emit(self, etype, code, value):
        with self.lock:
            if self.dev is None:
                raise RuntimeError("unplugged")
            self.dev.write(etype, code, value)
            self.dev.syn()

    def close(self):
        self.stop.set()
        if self.ff_thread.is_alive():
            self.ff_thread.join(timeout=2)
        self.unplug()

    def _ff_loop(self):
        while not self.stop.is_set():
            with self.lock:
                dev = self.dev
                fd = dev.fd if dev is not None else None
            if fd is None:
                time.sleep(0.01)
                continue
            try:
                ready, _, _ = select.select([fd], [], [], 0.01)
            except (OSError, ValueError):
                continue
            if not ready:
                continue
            with self.lock:
                if self.dev is not dev:
                    continue
                try:
                    self._ff_service(dev)
                except (BlockingIOError, OSError):
                    pass

    def _ff_service(self, dev):
        e = self.ecodes
        for ev in dev.read():
            if ev.type == EV_UINPUT and ev.code == UI_FF_UPLOAD:
                up = dev.begin_upload(ev.value)
                up.retval = 0
                eff = up.effect
                rum = eff.u.ff_rumble_effect
                self.log.event("ff_upload", echo=True, id=eff.id, strong=rum.strong_magnitude,
                               weak=rum.weak_magnitude, length_ms=eff.ff_replay.length)
                dev.end_upload(up)
            elif ev.type == EV_UINPUT and ev.code == UI_FF_ERASE:
                er = dev.begin_erase(ev.value)
                er.retval = 0
                self.log.event("ff_erase", echo=True, id=er.effect_id)
                dev.end_erase(er)
            elif ev.type == e.EV_FF:
                self.log.event("ff_play", echo=True, id=ev.code, value=ev.value)


class RealPad:
    """Writes input_event structs (struct timeval, u16 type, u16 code, s32 value) into an existing
    evdev node. Plug and unplug are physical acts here; force feedback goes to the kernel driver."""

    EVENT = struct.Struct("llHHi")

    def __init__(self, node, log):
        self.node = node
        self.log = log
        self.lock = threading.Lock()
        self.fd = None

    def start(self):
        self.fd = os.open(self.node, os.O_WRONLY | os.O_NONBLOCK)
        self.log.event("open_real", echo=True, node=self.node)

    @classmethod
    def pack(cls, etype, code, value, now=None):
        now = time.time() if now is None else now
        sec = int(now)
        return cls.EVENT.pack(sec, int((now - sec) * 1_000_000), etype, code, value)

    def emit(self, etype, code, value):
        with self.lock:
            os.write(self.fd, self.pack(etype, code, value) + self.pack(EV_SYN, SYN_REPORT, 0))

    def plug(self):
        raise RuntimeError("plug is physical on a real pad")

    def unplug(self):
        raise RuntimeError("unplug is physical on a real pad")

    def close(self):
        if self.fd is not None:
            os.close(self.fd)
            self.fd = None


def real_identity(node):
    """The node's identity from sysfs (no device I/O): bus, vendor, product, version, name."""
    base = os.path.join("/sys/class/input", os.path.basename(node), "device")
    def read(rel):
        with open(os.path.join(base, rel), encoding="utf-8") as f:
            return f.read().strip()
    return dict(bus=int(read("id/bustype"), 16), vid=int(read("id/vendor"), 16), pid=int(read("id/product"), 16),
                ver=int(read("id/version"), 16), name=read("name"))


def elite_attached():
    """True if a real wired Elite 2 (045e:0b00) is on this machine (sysfs, read-only)."""
    root = "/sys/class/input"
    for entry in os.listdir(root) if os.path.isdir(root) else []:
        try:
            with open(os.path.join(root, entry, "device", "id", "vendor"), encoding="utf-8") as f:
                vendor = int(f.read().strip(), 16)
            with open(os.path.join(root, entry, "device", "id", "product"), encoding="utf-8") as f:
                product = int(f.read().strip(), 16)
        except (OSError, ValueError):
            continue
        if (vendor, product) == REAL_ELITE_ID:
            return True
    return False


# ---- commands --------------------------------------------------------------------------------

class Commander:
    """Runs PAD commands in the order the script printed them, on its own thread, so a tap's sleep
    never holds up the FF thread or the reading of Godot's output."""

    def __init__(self, pad, log, virtual):
        self.pad = pad
        self.log = log
        self.virtual = virtual
        self.queue = queue.Queue()
        self.held = set()
        self.axes = {}
        self.thread = threading.Thread(target=self._loop, name="pad-commands", daemon=True)

    def start(self):
        self.thread.start()

    def submit(self, line):
        self.queue.put(line)

    def drain(self, timeout=5.0):
        done = threading.Event()
        self.queue.put(done)
        done.wait(timeout)

    def stop(self):
        self.queue.put(None)
        self.thread.join(timeout=5)

    def _loop(self):
        while True:
            item = self.queue.get()
            if item is None:
                return
            if isinstance(item, threading.Event):
                item.set()
                continue
            try:
                self.run(item)
            except Exception as ex:  # a bad command is logged, the run goes on
                self.log.event("error", echo=True, cmd=item, error=str(ex))

    def key(self, name, value):
        self.pad.emit(EV_KEY, code_of(name), value)
        (self.held.add if value else self.held.discard)(name)

    def axis(self, name, value):
        self.pad.emit(EV_ABS, code_of(name), value)
        self.axes[name] = value

    def run(self, line):
        parts = line.split()
        if not parts:
            return
        cmd, args = parts[0], parts[1:]
        if cmd == "press":
            self.key(args[0], 1)
        elif cmd == "release":
            self.key(args[0], 0)
        elif cmd == "tap":
            ms = int(args[1]) if len(args) > 1 else 90
            self.key(args[0], 1)
            time.sleep(ms / 1000)
            self.key(args[0], 0)
        elif cmd == "abs":
            self.axis(args[0], int(args[1]))
        elif cmd == "hat":
            name, value = HATS[args[0]]
            ms = int(args[1]) if len(args) > 1 else 90
            self.axis(name, value)
            time.sleep(ms / 1000)
            self.axis(name, 0)
        elif cmd == "sleep":
            time.sleep(int(args[0]) / 1000)
        elif cmd == "reset":
            for name in sorted(self.held):
                self.key(name, 0)
            for name, value in list(self.axes.items()):
                if value:
                    self.axis(name, 0)
        elif cmd == "unplug":
            self.pad.unplug()
            self.held.clear()
            self.axes.clear()
        elif cmd == "plug":
            self.pad.plug()
        elif cmd == "mark":
            self.log.event("mark", echo=False, text=" ".join(args))
            return
        else:
            raise ValueError("unknown command")
        self.log.event("cmd", echo=False, cmd=line)


# ---- Godot -----------------------------------------------------------------------------------

def run_phase(args, phase, env, commander, log):
    cmd = [args.godot]
    if not args.window:
        cmd.append("--headless")
    else:
        cmd += ["--windowed", "--resolution", args.resolution, "--position", "60,60"]
        if args.mute:
            cmd += ["--audio-driver", "Dummy"]
    if args.max_fps:
        cmd += ["--max-fps", str(args.max_fps)]
    cmd += ["--path", args.project, "--script", args.script, "--", "--no-relaunch", "--pad-phase=" + phase] + args.extra
    log.line("[pad_pilot] phase %s: %s" % (phase, " ".join(cmd)))
    started = time.time()
    proc = subprocess.Popen(cmd, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                            stdin=subprocess.DEVNULL, bufsize=1, text=True, errors="replace")
    summary = {"seen": False, "script_errors": []}

    def reader():
        for raw in proc.stdout:
            line = raw.rstrip("\n")
            if line.startswith("PAD "):
                commander.submit(line[4:].strip())
                log.line("[pad] " + line[4:].strip(), echo=args.verbose)
            else:
                if line.startswith("SUMMARY "):
                    summary["seen"] = True
                if "SCRIPT ERROR" in line:
                    summary["script_errors"].append(line.strip())
                log.line(line)

    thread = threading.Thread(target=reader, name="godot-out", daemon=True)
    thread.start()
    try:
        code = proc.wait(timeout=args.timeout)
    except subprocess.TimeoutExpired:
        proc.kill()  # our own child only
        proc.wait()
        thread.join(timeout=5)
        log.line("[pad_pilot] phase %s TIMEOUT after %.0f s (killed the Godot it launched)" % (phase, args.timeout))
        return 124
    thread.join(timeout=10)
    commander.drain()
    log.line("[pad_pilot] phase %s: Godot exited %d after %.1f s" % (phase, code, time.time() - started))
    errors = summary["script_errors"]
    if errors:
        # A game script error is a defect even when every check passed: the function it hit stopped there.
        distinct = sorted(set(errors))
        log.line("CHECK %s.no_script_errors FAIL %d script errors (%d distinct): %s" % (phase, len(errors), len(distinct), " | ".join(distinct)[:600]))
        if code == 0:
            code = 1
    else:
        log.line("CHECK %s.no_script_errors PASS" % phase)
    if code == 0 and not summary["seen"]:
        log.line("[pad_pilot] phase %s: no SUMMARY line, so the run is incomplete" % phase)
        return 3
    return code


def selftest():
    """Offline checks of the pieces that do not need a device: GUIDs, mapping, event packing."""
    assert sdl_crc16(b"123456789") == 0xBB3D, "CRC-16/ARC check value"
    assert sdl_guid(3, 0x045E, 0x02EA, 0x0301, "x", with_crc=False) == "030000005e040000ea02000001030000"
    exact, config = sdl_config(IDENTITIES["one-s"], GAME_ROOT)
    assert exact.startswith("0300") and exact.endswith("5e040000ea02000001030000") and "paddle1:b12" in config
    raw = RealPad.pack(EV_KEY, CODES["BTN_SOUTH"], 1, now=1000.25)
    assert len(raw) == 24 and RealPad.EVENT.unpack(raw) == (1000, 250000, EV_KEY, 0x130, 1)
    print("pad_pilot selftest ok: guid", exact)
    return 0


def main(argv):
    if "--" in argv:
        cut = argv.index("--")
        argv, extra = argv[:cut], argv[cut + 1:]
    else:
        extra = []
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--virtual", action="store_true", help="create a uinput pad (default)")
    p.add_argument("--real", metavar="EVENT_NODE", help="write into this existing evdev node instead")
    p.add_argument("--identity", choices=sorted(IDENTITIES), default="one-s")
    p.add_argument("--vid"), p.add_argument("--pid"), p.add_argument("--ver"), p.add_argument("--name")
    p.add_argument("--allow-elite-identity", action="store_true",
                   help="allow a virtual 045e:0b00 and drop the ignore hint; refused while a real one is attached")
    p.add_argument("--window", action="store_true", help="visible window (screenshots), not headless")
    p.add_argument("--mute", action="store_true", help="with --window: dummy audio driver")
    p.add_argument("--resolution", default="1280x800")
    p.add_argument("--max-fps", type=int, default=0)
    p.add_argument("--godot", default=os.environ.get("GODOT_BIN", "godot4"))
    p.add_argument("--project", default=GAME_ROOT)
    p.add_argument("--script", default=DEFAULT_SCRIPT)
    p.add_argument("--save-dir", help="kept between phases (default: a new temp folder)")
    p.add_argument("--phase", choices=["all", "main", "relaunch"], default="all")
    p.add_argument("--log", help="driver log file (default <save-dir>/pad-pilot.log)")
    p.add_argument("--no-paddle-config", action="store_true", help="do not set SDL_GAMECONTROLLERCONFIG")
    p.add_argument("--timeout", type=float, default=420.0, help="seconds per phase")
    p.add_argument("--verbose", action="store_true", help="echo PAD commands to stdout too")
    p.add_argument("--selftest", action="store_true")
    args = p.parse_args(argv)
    args.extra = extra
    if args.selftest:
        return selftest()
    if not shutil.which(args.godot) and not os.path.isfile(args.godot):
        print("[pad_pilot] Godot not found: %s" % args.godot, file=sys.stderr)
        return 2

    virtual = not args.real
    save_dir = os.path.abspath(args.save_dir) if args.save_dir else tempfile.mkdtemp(prefix="pad-pilot-")
    os.makedirs(save_dir, exist_ok=True)
    xdg = os.path.join(save_dir, "xdg")
    if args.phase in ("all", "main") and os.path.isdir(xdg) and os.listdir(xdg):
        print("[pad_pilot] %s already holds a save; the main phase needs a fresh one (pick a new --save-dir)" % xdg, file=sys.stderr)
        return 2
    os.makedirs(xdg, exist_ok=True)
    ff_path = os.path.join(save_dir, "ff-events.jsonl")
    log = Log(args.log or os.path.join(save_dir, "pad-pilot.log"), ff_path)

    if virtual:
        identity = dict(IDENTITIES[args.identity])
        for key in ("vid", "pid", "ver"):
            if getattr(args, key):
                identity[key] = int(getattr(args, key), 16)
        if args.name:
            identity["name"] = args.name.replace("_", " ")
        is_elite = (identity["vid"], identity["pid"]) == REAL_ELITE_ID
        if is_elite and not args.allow_elite_identity:
            print("[pad_pilot] a virtual 045e:0b00 would be hidden by the ignore hint that keeps a real Elite 2 out; "
                  "use --allow-elite-identity (only with no real Elite 2 attached)", file=sys.stderr)
            return 2
        if is_elite and elite_attached():
            print("[pad_pilot] a real Elite 2 is attached: refusing to drop the ignore hint", file=sys.stderr)
            return 2
        ignore_hint = None if is_elite else REAL_ELITE_HINT
        pad = VirtualPad(identity, log)
    else:
        identity = real_identity(args.real)
        ignore_hint = None
        pad = RealPad(args.real, log)

    guid, config = sdl_config(identity, args.project)
    env = dict(os.environ)
    for k in ("SDL_GAMECONTROLLERCONFIG", "SDL_GAMECONTROLLER_IGNORE_DEVICES", "SDL_GAMECONTROLLER_IGNORE_DEVICES_EXCEPT"):
        env.pop(k, None)
    env["XDG_DATA_HOME"] = xdg
    if ignore_hint:
        env["SDL_GAMECONTROLLER_IGNORE_DEVICES"] = ignore_hint
    if virtual:
        # Any other pad on the desk could be the game's primary one: every D-pad wait would time out.
        env["SDL_GAMECONTROLLER_IGNORE_DEVICES_EXCEPT"] = "0x%04x/0x%04x" % (identity["vid"], identity["pid"])
    if not args.no_paddle_config:
        env["SDL_GAMECONTROLLERCONFIG"] = config
    env.update(PAD_PILOT_MODE="virtual" if virtual else "real", PAD_PILOT_FF_LOG=ff_path,
               PAD_PILOT_GUID=guid, PAD_PILOT_NAME=identity["name"],
               PAD_PILOT_ID="%04x:%04x" % (identity["vid"], identity["pid"]),
               PAD_PILOT_PADDLE_CONFIG="" if args.no_paddle_config else "1",
               PAD_PILOT_STATE=os.path.join(save_dir, "pad-acceptance-state.json"),
               PAD_PILOT_SHOTS=os.path.join(save_dir, "shots") if args.window else "")
    log.line("[pad_pilot] save dir %s (XDG_DATA_HOME=%s)" % (save_dir, xdg))
    log.line("[pad_pilot] pad %s %s guid %s, ignore hint %s, paddle config %s" % (
        "virtual" if virtual else "real " + args.real, env["PAD_PILOT_ID"], guid, ignore_hint or "none",
        "off" if args.no_paddle_config else "on"))

    pad.start()
    commander = Commander(pad, log, virtual)
    commander.start()
    code = 0
    try:
        time.sleep(0.5)  # let udev publish the node before SDL scans
        phases = ["main", "relaunch"] if args.phase == "all" else [args.phase]
        for phase in phases:
            commander.submit("reset")
            commander.drain()
            result = run_phase(args, phase, env, commander, log)
            if result != 0 and code == 0:
                code = result
            if result in (124,) or (phase == "main" and result != 0 and not os.path.exists(env["PAD_PILOT_STATE"])):
                log.line("[pad_pilot] main phase left no state for the relaunch; stopping")
                break
    finally:
        commander.stop()
        pad.close()
    log.line("[pad_pilot] exit %d" % code)
    return code


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
