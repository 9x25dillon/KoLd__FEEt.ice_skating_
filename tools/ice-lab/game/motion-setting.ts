// game/motion-setting.ts — how much decorative motion the browser game shows:
// snow, ripples, sway, flashes and sliding buttons. The game used to follow the
// system's reduced-motion preference only; a player on a shared computer, or
// one who wants calm here and nowhere else, had no say. Presentation only: the
// solver, scoring and replays never read it.

type KeyValue = Pick<Storage, "getItem" | "setItem">;

export const MOTION_SETTINGS = [
  { id: "auto", name: "Follow my system" },
  { id: "reduced", name: "Reduced · fewer effects" },
  { id: "full", name: "Full · all effects" },
] as const;
export type MotionSetting = typeof MOTION_SETTINGS[number]["id"];
export const isMotionSetting = (v: unknown): v is MotionSetting => MOTION_SETTINGS.some(m => m.id === v);

export const MOTION_KEY = "edgework-motion";

/** The saved choice; anything missing, unknown or unreadable follows the system. */
export function loadMotionSetting(store: KeyValue | undefined): MotionSetting {
  try {
    const saved = store?.getItem(MOTION_KEY);
    return isMotionSetting(saved) ? saved : "auto";
  } catch { return "auto"; }
}

/** Storage failing loses the choice at the next visit, never the game. */
export function saveMotionSetting(store: KeyValue | undefined, setting: MotionSetting): void {
  try { store?.setItem(MOTION_KEY, setting); } catch { /* Session only. */ }
}

/** Whether to hold decorative motion back: the player's word first, else the system's. */
export const reducesMotion = (setting: MotionSetting, systemReduces: boolean): boolean =>
  setting === "auto" ? systemReduces : setting === "reduced";
