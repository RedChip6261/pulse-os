/**
 * Pulse OS v7 — ID Generator
 * Simple unique ID utility.
 */

export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function shortId(prefix = ''): string {
  return `${prefix}${Math.random().toString(36).slice(2, 10)}`;
}