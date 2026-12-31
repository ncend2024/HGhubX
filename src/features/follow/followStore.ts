import { useSyncExternalStore } from "react";

/* 追剧（老爷）：用户主动添加，本地缓存；更新 = 当前集数 > 已见集数 */
export type FollowItem = {
  sourceId: string;
  videoId: number;
  title: string;
  cover: string;
  episodeCount: number;
  seenEpisodes: number;
  addedAt: number;
};

const KEY = "hghubx.followSeries";
let cache: FollowItem[] | null = null;
const listeners = new Set<() => void>();

function load(): FollowItem[] {
  if (cache) return cache;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "[]") as unknown;
    cache = Array.isArray(raw) ? (raw as FollowItem[]).filter((i) => i && i.title) : [];
  } catch { cache = []; }
  return cache;
}
function save(next: FollowItem[]) {
  cache = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ignore */ }
  listeners.forEach((fn) => fn());
}
export function useFollowSeries(): FollowItem[] {
  return useSyncExternalStore(
    (fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
    load, load,
  );
}
export function isFollowing(sourceId: string, videoId: number): boolean {
  return load().some((i) => i.sourceId === sourceId && i.videoId === videoId);
}
/** 返回 true=已加入，false=已取消 */
export function toggleFollow(item: Omit<FollowItem, "addedAt" | "seenEpisodes">): boolean {
  const list = load();
  if (list.some((i) => i.sourceId === item.sourceId && i.videoId === item.videoId)) {
    save(list.filter((i) => !(i.sourceId === item.sourceId && i.videoId === item.videoId)));
    return false;
  }
  save([{ ...item, seenEpisodes: item.episodeCount, addedAt: Date.now() }, ...list]);
  return true;
}
export function markFollowSeen(sourceId: string, videoId: number, episodeCount: number) {
  save(load().map((i) => i.sourceId === sourceId && i.videoId === videoId
    ? { ...i, episodeCount, seenEpisodes: episodeCount } : i));
}
export function followNewCount(list: FollowItem[]): number {
  return list.filter((i) => i.episodeCount > i.seenEpisodes).length;
}
