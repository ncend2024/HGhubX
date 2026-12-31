/* 本剧片头/片尾（老爷）：按剧名缓存，覆盖全局秒数 */
export type SeriesSkip = { intro: number; outro: number };
const KEY = "hghubx.seriesSkip";
export const SERIES_SKIP_EVENT = "hg:series-skip-changed";
function loadAll(): Record<string, SeriesSkip> {
  try { return JSON.parse(localStorage.getItem(KEY) || "{}") as Record<string, SeriesSkip>; }
  catch { return {}; }
}
export function getSeriesSkip(title: string): SeriesSkip | null {
  if (!title) return null;
  return loadAll()[title] ?? null;
}
export function setSeriesSkip(title: string, skip: SeriesSkip | null) {
  if (!title) return;
  const all = loadAll();
  if (skip) all[title] = skip; else delete all[title];
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* ignore */ }
  window.dispatchEvent(new Event(SERIES_SKIP_EVENT));
}
