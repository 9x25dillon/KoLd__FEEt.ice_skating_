// Headless harness runs must not hear real controllers. pad-acceptance.test.mjs plugs a uinput Xbox pad
// in for the whole system, and a pad on the desk is one too: every Godot started meanwhile sees it, and its
// B press sent a harness's settings page back home mid-check (the intermittent settings_page_built /
// tiers_cycle failures, 2026-12-17). SDL hides every gamepad except 0000:0000, i.e. all of them; the
// harness's own events are synthetic and unaffected. pad-acceptance itself must not use this.
export const QUIET_PADS = {SDL_GAMECONTROLLER_IGNORE_DEVICES_EXCEPT: '0x0000/0x0000'};
