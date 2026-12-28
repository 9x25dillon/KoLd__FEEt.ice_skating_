# Plan: EDGEWORK on a Discord server

Written 2026-12-27 for the next hand-off. **Nothing here is built yet.** The owner asked for the game on their
Discord server; the choice between the two routes below, or both, is theirs.

## Route A: a download link for the full 3D game

The packages from `games/ice-run-godot/tools/playtest.mjs` are about 217 MB each, too big for an ordinary Discord
upload, so they need a host and a link.

1. Owner picks the host: itch.io (the page can be private or have a password) or a GitHub release (open to everyone,
   since the repo is public).
2. Run the Windows package on a Windows PC first. Only the Linux one has been run.
3. Post the link, with the "New in this build" part of the README.

## Route B: the browser game as a Discord Activity

An Activity is a web page Discord shows in a frame inside its own window. The browser game (`tools/ice-lab/game`)
suits that: 37 MB of static files, physics in the page, no game server, and only relative addresses. It is the
drawn-style game, not the 3D one. The 3D client needs its Node bridge and Forward+ rendering, so it would need a port.

**Who could play.** Discord launches an *unverified* Activity only in servers with fewer than 25 members, and only for
the owner, their developer team and invited testers. Everyone else needs the app verified. Settle this first: how many
members does the server have?

**Hosting is probably solved.** `.github/workflows/pages.yml` already publishes this build from `main`, at
`https://9x25dillon.github.io/KoLd__FEEt.ice_skating_/game/`. New work shows there only after it is merged.

### Steps

| # | Step | Who |
|---|---|---|
| 1 | Create the app in Discord's developer portal, turn on Activities, invite testers | Owner |
| 2 | Map the Activity's root to the Pages address; check that a mapping to a project sub-path works | Owner, with an agent's notes |
| 3 | Load the Embedded App SDK and call `ready()`, only when the page is opened inside Discord. The page elsewhere stays as it is. Bundle the SDK with the build: the lab has no dependencies today, so adding one is the owner's call | Agent |
| 4 | Test inside Discord: sound starts on a click, keyboard focus, a gamepad, the frame's size, and whether saved progress survives (the game keeps it in `localStorage`) | Both |
| 5 | Touch controls, if phones matter. None were found in the browser game | Agent, separate change |

### Not in this plan

Skating together. Everyone skates their own game; shared ice needs a server and is a project of its own.

### Done when

The owner launches it from their server, skates Glacier crossing to the end, closes it, reopens it, and knows whether
their progress was kept.

## Sources

- Who can launch an unverified Activity: <https://support-dev.discord.com/hc/articles/21204493235991-How-Can-My-Friends-Play-My-Activity>
- Address mapping and what the frame blocks: <https://discord.com/developers/docs/activities/development-guides/networking>
- Building one: <https://docs.discord.com/developers/activities/building-an-activity>

Read through search summaries on 2026-12-27, not page by page. Check them again before step 1.
