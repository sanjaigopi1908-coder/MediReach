/**
 * Stand-in for the `server-only` package under Vitest.
 *
 * The real package exists to make importing a module from a Client Component
 * a BUILD error; at runtime it does nothing. Vitest resolves its client
 * entry point and throws, which is why every service carrying the guard —
 * transport, hospital, places — was untestable, and why transport.test.ts
 * tests the pure algorithm beside the service instead of the service itself.
 *
 * Aliasing it here restores the ability to test those services. It does not
 * weaken the guard: `next build` still resolves the real package, so an
 * accidental client import is still a build failure.
 */
export {};
