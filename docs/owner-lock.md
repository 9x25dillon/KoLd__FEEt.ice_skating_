# Owner lock: the merge gate for shared contracts

Set up after the 2026-12-22 merge incident (see below). It holds for every session and agent on this machine.

## The rule

No merge to `main` that touches a shared solver contract or a race track goes in without the owner's explicit approval. **Protected paths:**

- `tools/ice-lab/sim/`: the solver, `REPLAY_SOLVER` and every contract it pins;
- `tools/ice-lab/test/fixtures/`: replay and mapping fixtures;
- `tools/ice-lab/game/serac-tracks.ts`: the track registry and its lock states;
- `tools/ice-lab/game/tracks/`: race track files.

**For agents:**

- Open pull requests that touch these paths as **drafts**.
- Never apply the `owner-lock` label.
- Never merge (`gh pr merge` is classifier-blocked anyway).
- Never flip a track to `locked: true` except in a commit that quotes the owner's lock message.

**The `Owner lock` CI check** (`.github/workflows/owner-lock.yml`) fails any pull request to `main` that touches a protected path until the owner applies the `owner-lock` label.

**What the check can't do:** every agent here acts through the owner's GitHub account. So GitHub can't tell the owner's label or merge from an agent's. The check records the owner's decision; the rule above is what keeps agents off it.

## What makes it binding (owner's settings)

Without branch protection, a red check doesn't stop a merge. Both PRs in the incident merged with Ice Lab checks failing. These need the owner:

1. **Branch protection on `main`:** require the `owner-lock` and `test (24)` / `test (26)` checks, and include administrators. The owner's account is the admin, so without "include administrators" the owner's own merge button bypasses the checks.
2. **Porter directive** (from the owner's terminal, `auric porter steer`): protect `tools/ice-lab/sim/`, `tools/ice-lab/test/fixtures/`, `tools/ice-lab/game/serac-tracks.ts` and `tools/ice-lab/game/tracks/`, so claims on them are denied without the owner.

## Reference platform

CI's **official Node** build is the reference for every pin and digest. CachyOS's `/usr/bin/node` rounds `Math.sin` differently in the last bit. Record or re-derive pins on the official build, or with inputs that use no libm (see `wave()` in `tools/ice-lab/test/surface-scenarios.ts`). A pin that passes only locally is not a pin.

## The 2026-12-22 incident

**Facts, from GitHub and the local logs:**

- **PR #260** (`feat/serac-descent` → `main`, head `98d7064`): opened 05:23:48 UTC and merged 05:24:00 UTC, 12 s later.
  - It carried the amended `/41` (the C2 contact-loss fix inside the `/41` tag), before the owner's `/42` ruling.
  - No reviews. Ice Lab checks red.
- **PR #261** (head `6f960e0`): opened 05:41:04 UTC by the Claude Code session `edaffbfc`, and merged 05:49:58 UTC.
  - It carried solver `/42` (accepted) and the unlocked Act I v1 track (not accepted).
  - The merge came 11 s after that session's last push, and before it had asked the owner to merge or lock.
  - No reviews. Ice Lab checks red.
- **Who:** both merges are by the `9x25dillon` account, with no GitHub App named.
  - No local record shows #260 being opened or either PR being merged. Searched: Claude Code transcripts and jobs, the Antigravity CLI history and brain logs, Codex and Qwen logs, kgirl's journal, Porter history, and fish and zsh history.
  - The agy session active then (`f4c2e7b1`) was resolving and merging PR #259, and refers to #260 as already merged.
  - The owner's GitHub security log (Settings → Security log, `action:pull_request.merge`) records the client of each merge. It is the only place left to attribute them.
- **Settings at the time:** `main` had no branch protection and no rulesets; auto-merge was disabled.
- **CI:** red on every `feat/serac-descent` push from `57f2ab8` (03:12 UTC) on. It was the Node 24 job's README status check first, then the floating-rink and lab-relief pins from `210ad99` on (the libm difference above). The session read only its local suite, which passed on CachyOS Node.

**Artifacts recorded at the amended `/41`:**

- **`test/fixtures/replay-v1.json` and `test/fixtures/setup-mapping-v1.json`.** Rebased at `a103369`, then rebased to `/42` with `digestsUnchanged: true`; byte-compared, they differ from `/41` in the tag alone. `/41` clips are refused by name (`test/surface.test.ts`).
- **The crossover let-go pin (`858623557`).** Recorded on `a103369` over a flat plane, where contact can't be lost, so the C2 fix doesn't reach it. It re-derives to the same value from `a103369` and from the containment tree, on both Node builds.
- **The floating-rink and lab-relief pins.** Recorded on CachyOS Node and never true on the reference platform. Re-derived on 2026-12-22 with exact-arithmetic inputs, identical on both builds and from `8ae029c`, `dcc37e5`, `a103369` and the containment tree.
- **Act I v1.** Quarantined (`tools/ice-lab/game/serac-tracks.ts`).
