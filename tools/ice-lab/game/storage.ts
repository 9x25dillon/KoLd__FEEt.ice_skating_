// game/storage.ts — the browser's saved data, or nothing where it is blocked.
//
// Blocked cookies, and some pages shown inside another site's frame, make the browser throw as soon as
// `localStorage` is named, before any getItem. A loader's own try/catch cannot help: the throw happens while
// its argument is worked out. So ask here once, and hand the answer to the loaders and savers.

/** localStorage, or undefined: the game then plays on and keeps nothing for the next visit. */
export function browserStorage(from: { readonly localStorage?: Storage } = globalThis): Storage | undefined {
  try { return from.localStorage ?? undefined; } catch { return undefined; }
}
