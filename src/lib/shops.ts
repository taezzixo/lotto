/** 1등 배출점(로또 명당) — public/data/stores.json 을 읽어 순위·지역·외부 지도 링크를 만든다. */

export type WinMethod = 'a' | 'm' | 's'; // 자동·수동·반자동

export interface Shop {
  id: string;
  name: string;
  addr: string;
  region?: string;
  gugun?: string;
  lat?: number;
  lng?: number;
  online?: boolean;
  wins: [number, WinMethod][];
}

export interface StoresFile {
  updatedAt: string;
  source: string;
  fromRound: number;
  toRound: number;
  shops: Shop[];
}

export interface ShopRank {
  shop: Shop;
  rank: number; // 공동 순위
  total: number;
  auto: number;
  manual: number;
  semi: number;
  last: number; // 마지막 1등 회차
}

export const METHOD_NAME: Record<WinMethod, string> = { a: '자동', m: '수동', s: '반자동' };

/** 시도 이름 정렬: 1등 배출이 많은 순 */
export function regions(shops: readonly Shop[]): { name: string; wins: number }[] {
  const m = new Map<string, number>();
  for (const s of shops) if (!s.online && s.region) m.set(s.region, (m.get(s.region) ?? 0) + s.wins.length);
  return [...m].map(([name, wins]) => ({ name, wins })).sort((a, b) => b.wins - a.wins || a.name.localeCompare(b.name, 'ko'));
}

export interface RankOptions {
  region?: string | null;
  fromRound?: number; // 이 회차 이상만 셈
  includeOnline?: boolean;
}

/** 기간·지역 안의 1등 배출 횟수 순위 (같으면 최근에 나온 곳이 위, 순위 숫자는 공동) */
export function rankShops(shops: readonly Shop[], opt: RankOptions = {}): ShopRank[] {
  const from = opt.fromRound ?? 0;
  const rows: ShopRank[] = [];
  for (const s of shops) {
    if (s.online && !opt.includeOnline) continue;
    if (opt.region && s.region !== opt.region) continue;
    let auto = 0;
    let manual = 0;
    let semi = 0;
    let last = 0;
    for (const [no, m] of s.wins) {
      if (no < from) continue;
      if (m === 'a') auto++;
      else if (m === 'm') manual++;
      else semi++;
      if (no > last) last = no;
    }
    const total = auto + manual + semi;
    if (total) rows.push({ shop: s, rank: 0, total, auto, manual, semi, last });
  }
  rows.sort((a, b) => b.total - a.total || b.last - a.last || a.shop.name.localeCompare(b.shop.name, 'ko'));
  rows.forEach((r, i) => (r.rank = i && rows[i - 1].total === r.total ? rows[i - 1].rank : i + 1));
  return rows;
}

/** 특정 회차의 1등 배출점(같은 곳에서 여러 장이면 한 줄에 개수) */
export function shopsOfRound(shops: readonly Shop[], round: number): { shop: Shop; methods: WinMethod[] }[] {
  const out: { shop: Shop; methods: WinMethod[] }[] = [];
  for (const s of shops) {
    const ms = s.wins.filter(([no]) => no === round).map(([, m]) => m);
    if (ms.length) out.push({ shop: s, methods: ms });
  }
  return out.sort((a, b) => Number(!!a.shop.online) - Number(!!b.shop.online) || (a.shop.region ?? '').localeCompare(b.shop.region ?? '', 'ko'));
}

/** 바깥 지도(리뷰·길찾기) 링크 — 리뷰는 각 서비스에서 보도록 연결만 한다 */
export function shopLinks(s: Shop) {
  const q = encodeURIComponent(`${s.name} ${s.addr}`);
  const nameQ = encodeURIComponent(s.name.replace(/,/g, ' '));
  const hasPos = s.lat !== undefined && s.lng !== undefined;
  return {
    naver: `https://map.naver.com/p/search/${q}`,
    kakao: `https://map.kakao.com/link/search/${encodeURIComponent(`${s.name} ${s.gugun ?? s.region ?? ''}`.trim())}`,
    route: hasPos ? `https://map.kakao.com/link/to/${nameQ},${s.lat},${s.lng}` : null,
  };
}

/** 두 좌표 사이 거리(km, 하버사인) */
export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
