"use client";

import { useSyncExternalStore } from "react";
import { MAX_COMPARE } from "./compare";

/** Saved and compared tools live only in this browser, so no account is needed. */
type ListKey = "saved" | "compare";
const storageKey = (key: ListKey) => `ai-trend-radar:${key}`;
const EMPTY: readonly string[] = [];
const cache: Partial<Record<ListKey, { raw: string | null; list: readonly string[] }>> = {};
const listeners = new Set<() => void>();

function read(key: ListKey): readonly string[] {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(storageKey(key));
  } catch {
    return cache[key]?.list ?? EMPTY;
  }
  const known = cache[key];
  if (known && known.raw === raw) return known.list;
  let list: readonly string[] = EMPTY;
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    if (Array.isArray(value)) list = value.filter((item): item is string => typeof item === "string");
  } catch { /* Unreadable data counts as an empty list. */ }
  cache[key] = { raw, list };
  return list;
}

export function setList(key: ListKey, list: readonly string[]) {
  const raw = JSON.stringify(list);
  cache[key] = { raw, list };
  try {
    window.localStorage.setItem(storageKey(key), raw);
  } catch { /* Private windows may block storage; the list then lasts until the page closes. */ }
  listeners.forEach((listener) => listener());
}

/** Adds or removes a tool. Adding beyond the compare limit drops the oldest choice. */
export function toggle(key: ListKey, slug: string) {
  const list = read(key);
  const next = list.includes(slug) ? list.filter((item) => item !== slug) : [...list, slug];
  setList(key, key === "compare" ? next.slice(-MAX_COMPARE) : next);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export const useList = (key: ListKey) => useSyncExternalStore(subscribe, () => read(key), () => EMPTY);
