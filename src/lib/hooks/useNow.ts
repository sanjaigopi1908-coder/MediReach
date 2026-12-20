'use client';

import { useSyncExternalStore } from 'react';

/**
 * The current time, read only in the browser, re-read on a tick.
 *
 * Two constraints meet here. Cache Components refuses an unstable value such
 * as `Date.now()` during a prerender, so the server must render without one.
 * And React treats the clock as external state, so reading it in an effect
 * and calling setState is the wrong primitive — `useSyncExternalStore` is
 * the one designed for a value that changes outside React.
 *
 * Returns null until mounted, which is also what the server renders, so
 * hydration matches. Callers show a dash, or omit the line, for that frame.
 */

type Clock = {
  subscribe: (onChange: () => void) => () => void;
  getSnapshot: () => number | null;
};

// One clock per interval, shared by every component using it: ten countdowns
// on a page should be one timer, not ten.
const clocks = new Map<number, Clock>();

function clockFor(intervalMs: number): Clock {
  const existing = clocks.get(intervalMs);
  if (existing) return existing;

  let snapshot: number | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  const listeners = new Set<() => void>();

  const clock: Clock = {
    subscribe(onChange) {
      listeners.add(onChange);

      // First subscriber: start the clock. This is what moves the snapshot
      // off null and gives the component its first real time.
      if (timer === undefined) {
        snapshot = Date.now();
        timer = setInterval(() => {
          snapshot = Date.now();
          for (const listener of listeners) listener();
        }, intervalMs);
      }

      return () => {
        listeners.delete(onChange);
        if (listeners.size === 0 && timer !== undefined) {
          clearInterval(timer);
          timer = undefined;
          // Dropped so the next mount does not read a stale moment.
          snapshot = null;
        }
      };
    },
    // Must return a stable value between ticks: returning Date.now() here
    // would be a new number on every render and loop forever.
    getSnapshot: () => snapshot,
  };

  clocks.set(intervalMs, clock);
  return clock;
}

export function useNow(intervalMs = 30_000): number | null {
  const clock = clockFor(intervalMs);
  return useSyncExternalStore(
    clock.subscribe,
    clock.getSnapshot,
    () => null, // server: no clock
  );
}
