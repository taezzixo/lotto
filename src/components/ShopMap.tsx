import { useEffect, useRef, useState } from 'react';
import type { Shop } from '../lib/shops.ts';

/** 카카오맵 JavaScript 키 (Cloudflare 빌드 변수 VITE_KAKAO_JS_KEY). 없으면 지도 대신 안내만 보인다. */
export const KAKAO_KEY = (import.meta.env.VITE_KAKAO_JS_KEY as string | undefined) || '';

/* eslint-disable @typescript-eslint/no-explicit-any */
let sdk: Promise<any> | null = null;
function loadKakao(): Promise<any> {
  if (sdk) return sdk;
  sdk = new Promise((resolve, reject) => {
    const w = window as any;
    if (w.kakao?.maps) return w.kakao.maps.load(() => resolve(w.kakao));
    const s = document.createElement('script');
    s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(KAKAO_KEY)}&autoload=false&libraries=clusterer`;
    s.async = true;
    s.onload = () => (w.kakao?.maps ? w.kakao.maps.load(() => resolve(w.kakao)) : reject(new Error('지도 키를 확인해 주세요.')));
    s.onerror = () => {
      sdk = null;
      reject(new Error('지도를 불러오지 못했어요.'));
    };
    document.head.appendChild(s);
  });
  return sdk;
}

interface Props {
  shops: Shop[]; // 좌표가 있는 판매점만
  selected: Shop | null;
  onSelect: (s: Shop) => void;
  here?: { lat: number; lng: number } | null;
}

export function ShopMap({ shops, selected, onSelect, here }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const ref = useRef<{ kakao: any; map: any; clusterer: any; byId: Map<string, any>; me?: any } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  // 지도 만들기 (한 번)
  useEffect(() => {
    if (!KAKAO_KEY || !box.current) return;
    let alive = true;
    loadKakao()
      .then((kakao) => {
        if (!alive || !box.current) return;
        const map = new kakao.maps.Map(box.current, { center: new kakao.maps.LatLng(36.3, 127.8), level: 13 });
        map.addControl(new kakao.maps.ZoomControl(), kakao.maps.ControlPosition.RIGHT);
        const clusterer = new kakao.maps.MarkerClusterer({ map, averageCenter: true, minLevel: 7, disableClickZoom: false });
        ref.current = { kakao, map, clusterer, byId: new Map() };
        setErr(null);
        draw();
      })
      .catch((e: Error) => alive && setErr(e.message));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 표시할 판매점이 바뀌면 표시를 다시 그리고 범위 맞춤
  const draw = () => {
    const r = ref.current;
    if (!r) return;
    const { kakao, map, clusterer } = r;
    clusterer.clear();
    r.byId.clear();
    const bounds = new kakao.maps.LatLngBounds();
    const markers = shops.map((s) => {
      const pos = new kakao.maps.LatLng(s.lat, s.lng);
      bounds.extend(pos);
      const m = new kakao.maps.Marker({ position: pos, title: `${s.name} (1등 ${s.wins.length}번)` });
      kakao.maps.event.addListener(m, 'click', () => onSelectRef.current(s));
      r.byId.set(s.id, m);
      return m;
    });
    clusterer.addMarkers(markers);
    if (markers.length) map.setBounds(bounds);
  };
  useEffect(draw, [shops]); // eslint-disable-line react-hooks/exhaustive-deps

  // 선택한 판매점으로 이동
  useEffect(() => {
    const r = ref.current;
    if (!r || !selected || selected.lat === undefined) return;
    r.map.setLevel(4);
    r.map.panTo(new r.kakao.maps.LatLng(selected.lat, selected.lng));
  }, [selected]);

  // 내 위치 표시
  useEffect(() => {
    const r = ref.current;
    if (!r) return;
    r.me?.setMap(null);
    if (!here) return;
    const pos = new r.kakao.maps.LatLng(here.lat, here.lng);
    r.me = new r.kakao.maps.CustomOverlay({ position: pos, content: '<span class="map-me" aria-label="내 위치"></span>', zIndex: 3 });
    r.me.setMap(r.map);
    r.map.setLevel(6);
    r.map.panTo(pos);
  }, [here]);

  if (!KAKAO_KEY) {
    return (
      <div className="shop-map placeholder" role="note">
        <p>지도는 카카오맵 키를 등록하면 나타나요. 아래 순위와 판매점 정보는 지금도 볼 수 있어요.</p>
      </div>
    );
  }
  return (
    <div className="shop-map-wrap">
      <div ref={box} className="shop-map" role="region" aria-label="1등 배출점 지도" />
      {err && (
        <p className="error" role="alert">
          {err}
        </p>
      )}
    </div>
  );
}
