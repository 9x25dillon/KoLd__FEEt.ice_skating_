// Preload for libm-guard.mjs (never imported by the suite): shift every
// platform-approximated Math function's result by one ulp, as another
// platform's libm may. LIBM_WOBBLE=1 shifts away from zero, -1 toward it.
// sqrt, the rounding functions and the arithmetic operators are IEEE-exact
// everywhere and are left alone; `**` cannot be intercepted (the static scan
// in test/libm-guard.test.ts bans it where inputs are made).

const f64 = new Float64Array(1), i64 = new BigInt64Array(f64.buffer);
const dir = BigInt(Number(process.env.LIBM_WOBBLE ?? 1));

function nudge(x) {
  if (!Number.isFinite(x) || x === 0) return x;
  f64[0] = x;
  i64[0] += (x > 0 ? 1n : -1n) * dir;
  return f64[0];
}

export const WOBBLED = ["sin", "cos", "tan", "asin", "acos", "atan", "atan2", "sinh", "cosh", "tanh", "asinh", "acosh", "atanh",
  "exp", "expm1", "log", "log1p", "log2", "log10", "pow", "hypot", "cbrt"];

for (const name of WOBBLED) {
  const orig = Math[name];
  Object.defineProperty(Math, name, { value: function (...a) { return nudge(orig.apply(Math, a)); }, writable: true, configurable: true });
}
