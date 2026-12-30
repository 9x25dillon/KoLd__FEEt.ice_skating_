import { strict as assert } from "node:assert";
import { test } from "node:test";
import { MOTION_KEY, MOTION_SETTINGS, loadMotionSetting, reducesMotion, saveMotionSetting } from "../game/motion-setting.ts";

function shelf() {
  const kept = new Map<string, string>();
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } };
}
const broken = { getItem: () => { throw new Error("no storage"); }, setItem: () => { throw new Error("no storage"); } };

test("the player's motion choice wins, and only Follow my system reads the system", () => {
  for (const system of [true, false]) {
    assert.equal(reducesMotion("auto", system), system);
    assert.equal(reducesMotion("reduced", system), true);
    assert.equal(reducesMotion("full", system), false);
  }
});

test("a motion choice survives a visit; a missing, unknown or unreadable one follows the system", () => {
  const store = shelf();
  assert.equal(loadMotionSetting(store), "auto");
  for (const { id } of MOTION_SETTINGS) { saveMotionSetting(store, id); assert.equal(loadMotionSetting(store), id); }
  store.setItem(MOTION_KEY, "sideways");
  assert.equal(loadMotionSetting(store), "auto");
  assert.equal(loadMotionSetting(undefined), "auto");
  assert.equal(loadMotionSetting(broken), "auto");
  assert.doesNotThrow(() => saveMotionSetting(broken, "full"));
});
