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

**Owner ruling (2026-12-22):** `owner-lock` is **advisory** while all agents share the owner's account. A bot-account migration is planned. Until then the Porter directive and the audit trail are the control.

**Porter directive (owner, effective 2026-12-22):** "agents open draft PRs only; never apply owner-lock, never merge, never auto-merge." It binds every session now. Porter showed no directive on record at 2026-12-22 07:10 UTC; it can only be entered from the owner's terminal (`auric porter steer`).

## What makes it binding (owner's settings)

Without branch protection, a red check doesn't stop a merge. Both PRs in the incident merged with Ice Lab checks failing. These need the owner:

1. **Branch protection on `main`:** require the `owner-lock` and `test (24)` / `test (26)` checks, and include administrators. The owner's account is the admin, so without "include administrators" the owner's own merge button bypasses the checks.
2. **Porter directive** (from the owner's terminal, `auric porter steer`): protect `tools/ice-lab/sim/`, `tools/ice-lab/test/fixtures/`, `tools/ice-lab/game/serac-tracks.ts` and `tools/ice-lab/game/tracks/`, so claims on them are denied without the owner.

## Reference platform

CI's **official Node** build is the reference for every pin and digest. CachyOS's `/usr/bin/node` rounds `Math.sin` differently in the last bit. Record or re-derive pins on the official build, or with inputs that use no libm (see `wave()` in `tools/ice-lab/test/surface-scenarios.ts`). A pin that passes only locally is not a pin.

**Standing rules (owner, 2026-12-22):**

- **"Green" claims cite the CI run ID and platform**, not a local run alone. Example: "Ice Lab checks run 50991110956, suite step of `test (24)` and `test (26)` (official Node 24/26): 1524 tests, 1523 pass; the job failed on the README check". Name the step when the job as a whole is red.
- **Test inputs are never generated from `Math.sin/cos/tan` or any platform-approximated function**, only from exact arithmetic or `sim/math.ts`. That covers skater inputs, surfaces, and closed-loop bots whose inputs come through variables.
- **The libm guard enforces it** (`tools/ice-lab/libm-guard.mjs`, CI step "libm guard" in the Node 26 job). It runs the whole suite twice, with every libm result shifted one ulp up and then down, as another platform's libm may round. It fails on any test outside `tools/ice-lab/test/libm-debt.json`. `test/libm-guard.test.ts` holds the static half.
- **The debt** (24 tests, 2026-12-22) only shrinks:
  - `math.test` compares `sim/math.ts` with libm by design (2).
  - The production pad → input mapping in `app/pad.ts` and `app/schemes.ts` moves the setup-mapping and JPSE fixtures and the 2Lo digests (12).
  - Board contact outside `sim/` (4).
  - Figures (2).
  - Camera and motion clips (4).
  - `sim/` itself calls no libm. Fixing the production sources re-pins owner-lock fixtures, so each fix is the owner's call.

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
  - The agy session active then (`f4c2e7b1`) was resolving PR #259 and refers to #260 as already merged. **Correction (2026-12-22, later audit): agy did not merge #259 either.** It was waiting on CI to merge it when its own check (transcript step 710) found #259 already `MERGED`, at head `e8ff9bd`, before the two fix commits it had just pushed.
  - The owner's GitHub security log (Settings → Security log, `action:pull_request.merge`) records the client of each merge. It is the only place left to attribute them.
- **Settings at the time:** `main` had no branch protection and no rulesets; auto-merge was disabled.
- **CI:** red on every `feat/serac-descent` push from `57f2ab8` (03:12 UTC) on. It was the Node 24 job's README status check first, then the floating-rink and lab-relief pins from `210ad99` on (the libm difference above). The session read only its local suite, which passed on CachyOS Node.

**Artifacts recorded at the amended `/41`:**

- **`test/fixtures/replay-v1.json` and `test/fixtures/setup-mapping-v1.json`.** Rebased at `a103369`, then rebased to `/42` with `digestsUnchanged: true`; byte-compared, they differ from `/41` in the tag alone. `/41` clips are refused by name (`test/surface.test.ts`).
- **The crossover let-go pin (`858623557`).** Recorded on `a103369` over a flat plane, where contact can't be lost, so the C2 fix doesn't reach it. It re-derives to the same value from `a103369` and from the containment tree, on both Node builds.
- **The floating-rink and lab-relief pins.** Recorded on CachyOS Node and never true on the reference platform. Re-derived on 2026-12-22 with exact-arithmetic inputs, identical on both builds and from `8ae029c`, `dcc37e5`, `a103369` and the containment tree.
  - **The three changed values** (floating rink under Simulation, under Explorer, lab relief) **are an input-generation change, not physics.** The scenario's stick inputs used to come from `Math.sin`, which rounds differently on the two Node builds. They now come from `wave()`, which is exact arithmetic. The solver was never nondeterministic: given identical inputs it gives identical states on both builds, from all four trees (owner, 2026-12-22: root cause accepted).
- **Act I v1.** Quarantined (`tools/ice-lab/game/serac-tracks.ts`).

## Merge attribution and merge instructions (audit, 2026-12-22)

The owner asked for every agent config and session to be searched for auto-merge or merge-when-green instructions, alongside the owner's own check of the GitHub security log.

**Five merges, one pattern.** Each came 5–17 s after a push, a PR's creation or a ready-for-review, on the owner's account, with no GitHub App named and no auto-merge event:

| PR | Trigger | Merged | Gap |
|---|---|---|---|
| #260 `feat/serac-descent` | opened 05:23:48 UTC, title "Feat/serac descent" | 05:24:00 | 12 s |
| #259 `feat/unreal-ref-realism` | agy pushed `e8ff9bd` at 05:38:16; your account marked the PR ready for review at 05:25:02 | 05:38:33 | 17 s |
| #261 `feat/serac-descent` | the Claude session's last push, 05:49:47 | 05:49:58 | 11 s |
| #262 `fix/serac-containment` (approved by the owner) | a draft; marked ready for review 06:50:25 | 06:50:30 | 5 s |
| #263 `feat/serac-act1-v2` → `fix/serac-containment` | a draft; marked ready for review 06:50:39 | 06:50:45 | 6 s |

**#262 and #263** (found 07:27 UTC): both drafts, each marked ready and merged within 6 s, 20 s apart, by the owner's account, with no app named and **no `owner-lock` label on either**.
- The owner had approved #262 and said they would label and merge it themselves.
- #263 was the Act I v2 lock request. It merged into `fix/serac-containment`, which had just merged, so its commits did not reach `main`; they continue in draft PR #265.
- The Claude session `edaffbfc` was idle between turns: its previous turn ended about 06:36, and the owner's "#262 approved; I will add owner-lock and merge personally" message reached it at 06:54:22 UTC, four minutes after both merges. Its transcript has no command in 06:37–06:54.

- **agy, by its own logs:**
  - agy's tool hook log (`~/.gemini/config/hooks/guard.log`) shows no agy tool call from 04:37:54 to 05:25:18 UTC. #260's creation and merge and #259's ready-for-review all fall in that gap.
  - agy's transcript contains no `gh pr merge`, no `gh pr ready` and no PR creation for `feat/serac-descent`.
- **No other agent log was written in the window** (21:15–21:56 PST): only agy session `f4c2e7b1` and Claude job `edaffbfc` wrote logs. The Claude session's transcript has no merge command; `gh pr merge` is classifier-blocked for it.
- **GitHub side:**
  - No workflow merges: the only runs in the window are CI on push or pull_request.
  - `allow_auto_merge` was false, and no auto-merge event is recorded.
  - No merge app or approvals policy is installed in the repo.
- **Local schedulers:** the only user timers are `psd-resync` (profile-sync-daemon) and `kgirl-vault`. There is no crontab.
- **What fits:** #260's title is the one GitHub's web "Compare & pull request" button fills in from the branch name. Together with the 11–17 s gaps after each push, this fits a person, or a session not on this machine, using the GitHub web or mobile UI on the owner's account. **Not proven:** the security log entries for `pull_request.merge` and `pull_request.ready_for_review` carry the user agent and any OAuth application, and they settle it.
- **Not read:** KDE's clipboard history (`~/.local/share/klipper`, written in the window). It is the owner's clipboard, not an agent log.

**Merge instructions found:**

1. `~/.claude/skills/hanoffed/SKILL.md:139`, Claude's session-close skill: "Merge when MERGEABLE and checks pass (or none exist), with the repo's merge style. If blocked, give the user `! gh pr merge <n> --merge`." **This is a merge-when-green instruction**, and it conflicts with the directive. agy has its own copy, `~/.gemini/config/skills/hanoffed`, which "commits, pushes, opens and merges PRs safely". The owner ran `/hanoffed` in agy at 04:03:41 UTC; agy's logs show no merge from that run.
2. `~/.codex/skills/compulsion/SKILL.md:50`: offers "commit, push, and merge?" and waits for the user's yes.
3. agy session `f4c2e7b1`, owner prompt at 05:30:13 UTC: "resolve all 8 issues without losing any working code! then merge it" (PR #259). agy planned to merge once green and never ran the merge.
4. agy's guard hook (`kgirl_guard.py`) forces a confirmation for `gh pr create|merge|close` ("GitHub write") and for `git merge`.
5. **Nothing else matched** in Claude's global `CLAUDE.md` or settings, the repo's agent files, `.github/`, or the Codex, Qwen, kgirl and Porter configs. The patterns searched: auto-merge, merge when green / once checks pass, `gh pr merge`, `--auto`.

**Owner's to change:** item 1 (both copies of `hanoffed`) should stop at "give the owner the `!` line" under the directive. Agents don't edit another agent's config, so this is left to the owner.
