import { SavedDocument } from "../types/document";

const STORAGE_KEY = "but_so_history_v1";
const MAX_HISTORY_ITEMS = 20;

export function loadHistory(): SavedDocument[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHistory(items: SavedDocument[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX_HISTORY_ITEMS)));
  } catch {
    // If quota is tight, keep text without thumbnails
    try {
      const stripped = items.slice(0, 10).map((doc) => ({
        ...doc,
        thumbnailDataUrl: undefined,
        pages: doc.pages.map((p) => ({ ...p, thumbnailDataUrl: "" })),
      }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stripped));
    } catch {
      // Ignore storage failures silently
    }
  }
}

export function upsertHistoryItem(item: SavedDocument): SavedDocument[] {
  const existing = loadHistory().filter((d) => d.id !== item.id);
  const next = [item, ...existing].slice(0, MAX_HISTORY_ITEMS);
  saveHistory(next);
  return next;
}

export function deleteHistoryItem(id: string): SavedDocument[] {
  const next = loadHistory().filter((d) => d.id !== id);
  saveHistory(next);
  return next;
}
