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
/** 下拉刷新追剧集数：只更新 episodeCount，seenEpisodes 不动，新集靠差值标记 */
export function updateFollowEpisodeCounts(counts: Array<{ sourceId: string; videoId: number; episodeCount: number }>) {
  if (!counts.length) return;
  const byKey = new Map(counts.map((c) => [`${c.sourceId}:${c.videoId}`, c.episodeCount]));
  save(load().map((i) => {
    const next = byKey.get(`${i.sourceId}:${i.videoId}`);
    return next !== undefined && next > 0 ? { ...i, episodeCount: next } : i;
  }));
}
const CHECK_AT_KEY = "hghubx.followCheckAt";
export function followLastCheckAt(): number {
  try { return Number(localStorage.getItem(CHECK_AT_KEY)) || 0; } catch { return 0; }
}
/** 逐部查追剧最新集数（顺序请求，不并发压源站）；返回更新部数与新增集数 */
export async function refreshFollowEpisodeCounts(
  fetchDetail: (sourceId: string, videoId: number) => Promise<{ episodes?: unknown[] } | null>,
): Promise<{ updatedShows: number; addedEpisodes: number }> {
  const counts: Array<{ sourceId: string; videoId: number; episodeCount: number }> = [];
  let updatedShows = 0;
  let addedEpisodes = 0;
  for (const item of load()) {
    try {
      const detail = await fetchDetail(item.sourceId, item.videoId);
      const count = detail?.episodes?.length ?? 0;
      if (count > 0) {
        counts.push({ sourceId: item.sourceId, videoId: item.videoId, episodeCount: count });
        if (count > item.episodeCount) { updatedShows++; addedEpisodes += count - item.episodeCount; }
      }
    } catch { /* 单部失败跳过 */ }
  }
  updateFollowEpisodeCounts(counts);
  try { localStorage.setItem(CHECK_AT_KEY, String(Date.now())); } catch { /* ignore */ }
  return { updatedShows, addedEpisodes };
}
/** 批量取消追剧（管理模式） */
export function removeFollows(items: Array<{ sourceId: string; videoId: number }>) {
  if (!items.length) return;
  const drop = new Set(items.map((i) => `${i.sourceId}:${i.videoId}`));
  save(load().filter((i) => !drop.has(`${i.sourceId}:${i.videoId}`)));
}
