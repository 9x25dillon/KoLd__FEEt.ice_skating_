// One-click local launcher for the EDGEWORK presentation showcase.
await import("./tools/ice-lab/app/build.mjs");
process.env.ICE_ENTRY = "/showcase/";
await import("./tools/ice-lab/app/serve.mjs");
