import { useEffect, useMemo, useRef, useState } from 'react';
import type { Actions, AppData } from '../App.tsx';
import { METHOD_NAME, distanceKm, rankShops, regions, shopLinks, shopsOfRound, type Shop, type ShopRank, type StoresFile } from '../lib/shops.ts';
import { dateKo } from '../lib/format.ts';
import { KAKAO_KEY, ShopMap } from './ShopMap.tsx';
import { IconClose } from './Icons.tsx';
import { StatsNav } from './Stats.tsx';

let cache: Promise<StoresFile> | null = null;
function loadStores(): Promise<StoresFile> {
  cache ??= fetch('./data/stores.json', { cache: 'no-cache' }).then((r) => {
    if (!r.ok) throw new Error(`배출점 데이터를 불러오지 못했어요 (${r.status})`);
    return r.json() as Promise<StoresFile>;
  });
  cache.catch(() => (cache = null));
  return cache;
}

type Span = 'all' | 260 | 52;
const SPANS: { id: Span; label: string }[] = [
  { id: 'all', label: '전체' },
  { id: 260, label: '최근 5년' },
  { id: 52, label: '최근 1년' },
];
const PAGE = 20;

export function Shops({ data, actions }: { data: AppData; actions: Actions }) {
  const [doc, setDoc] = useState<StoresFile | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [region, setRegion] = useState<string>('');
  const [span, setSpan] = useState<Span>('all');
  const [shown, setShown] = useState(PAGE);
  const [sel, setSel] = useState<Shop | null>(null);
  const [here, setHere] = useState<{ lat: number; lng: number } | null>(null);
  const [locMsg, setLocMsg] = useState<string | null>(null);

  useEffect(() => {
    loadStores().then(setDoc, (e: Error) => setErr(e.message));
  }, []);

  const fromRound = doc && span !== 'all' ? doc.toRound - span + 1 : 0;
  const ranks = useMemo(() => (doc ? rankShops(doc.shops, { region: region || null, fromRound }) : []), [doc, region, fromRound]);
  const regionList = useMemo(() => (doc ? regions(doc.shops) : []), [doc]);
  const onMap = useMemo(() => ranks.map((r) => r.shop).filter((s) => s.lat !== undefined), [ranks]);
  const online = useMemo(() => doc?.shops.find((s) => s.online), [doc]);
  const latestRound = doc?.toRound ?? data.latest.no;
  const latestShops = useMemo(() => (doc ? shopsOfRound(doc.shops, latestRound) : []), [doc, latestRound]);
  const near = useMemo(() => {
    if (!here || !doc) return [];
    return rankShops(doc.shops)
      .filter((r) => r.shop.lat !== undefined)
      .map((r) => ({ ...r, km: distanceKm(here.lat, here.lng, r.shop.lat!, r.shop.lng!) }))
      .filter((r) => r.km <= 5)
      .sort((a, b) => a.km - b.km)
      .slice(0, 10);
  }, [here, doc]);

  const locate = () => {
    if (!navigator.geolocation) return setLocMsg('이 브라우저에서는 위치를 쓸 수 없어요.');
    setLocMsg('위치를 확인하는 중…');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setHere({ lat: p.coords.latitude, lng: p.coords.longitude });
        setLocMsg(null);
      },
      () => setLocMsg('위치 권한이 꺼져 있어요. 지역을 골라 찾아 주세요.'),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  };

  const totalWins = doc ? doc.shops.reduce((a, s) => a + s.wins.length, 0) : 0;
  const offlineShops = doc ? doc.shops.filter((s) => !s.online).length : 0;

  return (
    <div className="view">
      <StatsNav cur="shops" go={actions.go} />
      <header className="view-head">
        <h2>1등 명당</h2>
        <p>
          {doc
            ? `제${doc.fromRound}회~제${doc.toRound}회 1등 ${totalWins.toLocaleString('ko-KR')}장이 나온 판매점 ${offlineShops.toLocaleString('ko-KR')}곳을 지도와 순위로 모았어요.`
            : '1등이 나온 판매점을 불러오는 중이에요…'}
        </p>
      </header>

      {err && (
        <section className="sheet empty" role="alert">
          <p>{err}</p>
          <button type="button" className="btn" onClick={() => (setErr(null), loadStores().then(setDoc, (e: Error) => setErr(e.message)))}>
            다시 불러오기
          </button>
        </section>
      )}

      {doc && (
        <>
          <div className="filters">
            <label className="field inline">
              <span className="sr-only">지역</span>
              <select value={region} onChange={(e) => (setRegion(e.target.value), setShown(PAGE))} aria-label="지역">
                <option value="">전국</option>
                {regionList.map((r) => (
                  <option key={r.name} value={r.name}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="seg" role="group" aria-label="기간">
              {SPANS.map((s) => (
                <button key={s.id} type="button" aria-pressed={span === s.id} onClick={() => (setSpan(s.id), setShown(PAGE))}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <section className="sheet" aria-labelledby="map-title">
            <div className="sheet-head">
              <h3 id="map-title">{region || '전국'} 1등 배출점 지도</h3>
              <button type="button" className="btn ghost small" onClick={locate}>
                내 주변 명당
              </button>
            </div>
            <ShopMap shops={onMap} selected={sel} onSelect={setSel} here={here} />
            {locMsg && <p className="notice">{locMsg}</p>}
            {here && (
              <div style={{ marginTop: 12 }}>
                <h4 className="sub-title">반경 5km 안 1등 배출점</h4>
                {near.length ? (
                  <ol className="rank-list">
                    {near.map((r) => (
                      <RankRow key={r.shop.id} r={r} onOpen={setSel} extra={`${r.km < 1 ? `${Math.round(r.km * 1000)}m` : `${r.km.toFixed(1)}km`}`} />
                    ))}
                  </ol>
                ) : (
                  <p className="notice">반경 5km 안에는 1등이 나온 판매점이 없어요.</p>
                )}
              </div>
            )}
            {KAKAO_KEY && <p className="notice">숫자 원을 누르면 확대되고, 표시를 누르면 판매점 정보가 열려요.</p>}
          </section>

          <div className="grid-2">
            <section className="sheet" aria-labelledby="rank-title">
              <div className="sheet-head">
                <h3 id="rank-title">
                  {region || '전국'} 1등 많이 나온 판매점
                </h3>
                <p>{span === 'all' ? `제${doc.fromRound}회부터` : SPANS.find((s) => s.id === span)!.label}</p>
              </div>
              {ranks.length ? (
                <>
                  <ol className="rank-list">
                    {ranks.slice(0, shown).map((r) => (
                      <RankRow key={r.shop.id} r={r} onOpen={setSel} />
                    ))}
                  </ol>
                  {shown < ranks.length && (
                    <button type="button" className="btn ghost" style={{ marginTop: 12 }} onClick={() => setShown((n) => n + PAGE)}>
                      {Math.min(PAGE, ranks.length - shown)}곳 더 보기
                    </button>
                  )}
                </>
              ) : (
                <p className="notice">이 기간에 1등이 나온 판매점이 없어요.</p>
              )}
            </section>

            <section className="sheet" aria-labelledby="latest-shops-title">
              <div className="sheet-head">
                <h3 id="latest-shops-title">제{latestRound}회 1등 배출점</h3>
                <p>{data.byNo.get(latestRound) ? dateKo(data.byNo.get(latestRound)!.date) : ''}</p>
              </div>
              <ul className="mini-list">
                {latestShops.map(({ shop, methods }) => (
                  <li key={shop.id}>
                    <button type="button" className="row-btn" onClick={() => setSel(shop)}>
                      <span className="row-meta">
                        <b>{shop.name}</b>
                        <span>{shop.online ? '인터넷 구매' : shop.addr}</span>
                      </span>
                      <span className="badge">{methodSummary(methods)}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {online && (
                <p className="notice" style={{ marginTop: 10 }}>
                  인터넷으로 산 1등은 지금까지 {online.wins.length}장이에요. 판매점이 아니라 지도에는 없어요.
                </p>
              )}
            </section>
          </div>

          <section className="sheet" aria-labelledby="truth-title">
            <div className="sheet-head">
              <h3 id="truth-title">명당에 대해 알아 둘 것</h3>
            </div>
            <p>
              1등이 많이 나온 곳은 대부분 복권이 많이 팔리는 곳이에요. 어느 판매점에서 사도 한 게임의 1등 확률은 8,145,060분의 1로 같아요. 리뷰와 분위기는
              네이버 지도와 카카오맵에서 확인해 보세요.
            </p>
            <p className="notice" style={{ marginTop: 8 }}>
              자료: 동행복권 당첨 판매점 조회(제{doc.fromRound}회부터 공개). 판매점 이름과 주소는 가장 최근 1등 때 기준이라 지금은 바뀌었을 수 있어요.
            </p>
          </section>
        </>
      )}

      {sel && <ShopSheet shop={sel} data={data} onClose={() => setSel(null)} />}
    </div>
  );
}

function methodSummary(ms: string[]): string {
  const c = { a: 0, m: 0, s: 0 } as Record<string, number>;
  ms.forEach((m) => c[m]++);
  return (['a', 'm', 's'] as const)
    .filter((k) => c[k])
    .map((k) => `${METHOD_NAME[k]} ${c[k]}`)
    .join(', ');
}

function RankRow({ r, onOpen, extra }: { r: ShopRank; onOpen: (s: Shop) => void; extra?: string }) {
  return (
    <li>
      <button type="button" className="row-btn" onClick={() => onOpen(r.shop)}>
        <span className={`rank-no${r.rank <= 3 ? ' top' : ''}`}>{r.rank}</span>
        <span className="row-meta">
          <b>{r.shop.name}</b>
          <span>
            {r.shop.region} {r.shop.gugun ?? ''}
            {extra ? `, ${extra}` : ''}
          </span>
        </span>
        <span className="rank-count">
          <b>{r.total}</b>
          <small>번</small>
        </span>
      </button>
    </li>
  );
}

function ShopSheet({ shop, data, onClose }: { shop: Shop; data: AppData; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  const links = shopLinks(shop);
  const wins = [...shop.wins].sort((a, b) => b[0] - a[0]);
  const count = (m: string) => shop.wins.filter(([, x]) => x === m).length;
  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="result" role="dialog" aria-modal="true" aria-labelledby="shop-title" tabIndex={-1} ref={ref}>
        <div className="result-head">
          <div>
            <h2 id="shop-title">{shop.name}</h2>
            <p>{shop.online ? '동행복권 인터넷 판매' : shop.addr}</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기">
            <IconClose />
          </button>
        </div>
        <div className="stats" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          <div className="stat">
            <span>1등</span>
            <b>{shop.wins.length}번</b>
          </div>
          <div className="stat">
            <span>자동</span>
            <b>{count('a')}번</b>
          </div>
          <div className="stat">
            <span>수동·반자동</span>
            <b>{count('m') + count('s')}번</b>
          </div>
        </div>
        {!shop.online && (
          <div className="actions" style={{ marginTop: 14 }}>
            <a className="btn" href={links.naver} target="_blank" rel="noreferrer">
              네이버 지도 리뷰
            </a>
            <a className="btn ghost" href={links.kakao} target="_blank" rel="noreferrer">
              카카오맵 리뷰
            </a>
            {links.route && (
              <a className="btn ghost" href={links.route} target="_blank" rel="noreferrer">
                길찾기
              </a>
            )}
          </div>
        )}
        <h3 className="sub-title" style={{ marginTop: 18 }}>
          1등 나온 회차
        </h3>
        <ul className="win-rounds">
          {wins.map(([no, m], i) => (
            <li key={`${no}-${i}`}>
              <b>제{no}회</b>
              <span>{data.byNo.get(no) ? dateKo(data.byNo.get(no)!.date) : ''}</span>
              <span>{METHOD_NAME[m]}</span>
            </li>
          ))}
        </ul>
        <p className="notice" style={{ marginTop: 12 }}>
          리뷰와 영업 여부는 네이버 지도·카카오맵에서 확인해 주세요. 이 사이트는 리뷰를 모으지 않아요.
        </p>
      </div>
    </div>
  );
}
