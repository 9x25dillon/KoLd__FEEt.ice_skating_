import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loadHistory } from "../app/router.ts";
import { loadMotionSetting } from "../game/motion-setting.ts";
import { browserStorage } from "../game/storage.ts";
import { loadPlayed } from "../game/tieroffer.ts";
import { loadDecisions } from "../game/tiers.ts";

test("blocked browser storage reads as no storage, and every loader starts fresh from it", () => {
  const blocked = { get localStorage(): Storage { throw new Error("The operation is insecure."); } };
  const store = browserStorage(blocked);
  assert.equal(store, undefined);
  assert.equal(browserStorage({}), undefined);
  assert.deepEqual([loadHistory(store), loadDecisions(store), loadPlayed(store), loadMotionSetting(store)], [[], [], 0, "auto"]);
  const open = { getItem: () => null } as unknown as Storage;
  assert.equal(browserStorage({ localStorage: open }), open);
});

test("main.ts names localStorage only inside a try", () => {
  const main = readFileSync(new URL("../game/main.ts", import.meta.url), "utf8").split("\n");
  // The saved setup's try opens on the line above its read.
  const bare = main.flatMap((line, i) => /\blocalStorage\b/.test(line) && !/\btry\b/.test(line) && !/^\s*try \{\s*$/.test(main[i - 1] ?? "") ? [`${i + 1}: ${line.trim()}`] : []);
  assert.deepEqual(bare, []);
});
