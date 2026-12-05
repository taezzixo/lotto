#!/usr/bin/env python3
"""1등 배출점(로또 명당) 수집 — public/data/stores.json

출처: 동행복권 「당첨 판매점 조회」 화면이 쓰는 JSON
  https://www.dhlottery.co.kr/wnprchsplcsrch/selectLtWnShp.do?srchWnShpRnk=all&srchLtEpsd={회차}
  (판매점 ID·상호·주소·시도·구군·위도·경도·자동/수동, 262회부터 공개)

검증: 회차마다 1등 배출점 수 = draws.json의 1등 당첨자 수. 다르면 그 회차는 반영하지 않고 다음 실행에서 다시 시도.
수집이 실패해도 당첨번호 파이프라인은 멈추지 않는다(이 스크립트는 항상 0으로 끝나고 요약만 남김).

사용:
  python3 scripts/update_stores.py                     # 빠진 회차만 공식 API로 채움(최대 --max 회차)
  python3 scripts/update_stores.py --seed-from FILE    # 같은 필드 구조의 미러 파일로 전체 재구축(검증 후)
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sys
import time
from pathlib import Path
from urllib.request import Request, build_opener

DATA_DIR = Path(os.environ.get("LOTTO_DATA_DIR", "public/data"))
DRAWS_PATH = DATA_DIR / "draws.json"
STORES_PATH = DATA_DIR / "stores.json"
OFFICIAL_BASE = (os.environ.get("LOTTO_OFFICIAL_BASE") or "https://www.dhlottery.co.kr").rstrip("/")
API = OFFICIAL_BASE + "/wnprchsplcsrch/selectLtWnShp.do?srchWnShpRnk=all&srchLtEpsd={}"
UA = "Mozilla/5.0 (compatible; LottoLabBot/2.0)"
START = 262
ONLINE_IDS = {"51100000"}  # 인터넷 복권판매사이트(동행복권) — 지도에 표시하지 않음
METHOD = {"자동": "a", "수동": "m", "반자동": "s"}
KST = dt.timezone(dt.timedelta(hours=9))

_opener = build_opener()


def clean(s):
    if s is None:
        return None
    s = " ".join(str(s).split()).strip()
    return s or None


def fetch(no: int) -> list[dict] | None:
    """회차의 1등 배출점 행 목록. 네트워크·형식 실패면 None."""
    req = Request(API.format(no), headers={
        "User-Agent": UA,
        "Referer": OFFICIAL_BASE + "/",
        "Accept": "application/json, text/javascript, */*; q=0.01",
    })
    for attempt in range(4):
        try:
            with _opener.open(req, timeout=15) as r:
                body = r.read().decode("utf-8", "replace").strip()
            if body:
                data = json.loads(body)
                rows = (data.get("data") or {}).get("list") or []
                return [row_from_official(no, it) for it in rows if str(it.get("wnShpRnk")) == "1"]
        except Exception:
            pass
        time.sleep(1 + attempt)
    return None


def row_from_official(no: int, it: dict) -> dict:
    return {
        "round": no,
        "id": str(it.get("ltShpId")),
        "name": clean(it.get("shpNm")),
        "addr": clean(it.get("shpAddr")),
        "region": clean(it.get("tm1ShpLctnAddr")),
        "gugun": clean(it.get("tm2ShpLctnAddr")),
        "lat": it.get("shpLat"),
        "lng": it.get("shpLot"),
        "method": clean(it.get("atmtPsvYnTxt")),
    }


def row_from_mirror(it: dict) -> dict:
    """uriseozz/lotto-data stores.json 형식(같은 공식 API를 옮겨 담은 것)"""
    return {
        "round": int(it["round"]),
        "id": str(it.get("shop_id")),
        "name": clean(it.get("name")),
        "addr": clean(it.get("addr")),
        "region": clean(it.get("region")),
        "gugun": clean(it.get("gugun")),
        "lat": it.get("lat"),
        "lng": it.get("lot"),
        "method": clean(it.get("method")),
    }


def load_draws() -> dict[int, dict]:
    return {d["no"]: d for d in json.loads(DRAWS_PATH.read_text("utf-8"))}


def load_rows() -> list[dict]:
    """stores.json(판매점 단위) → 회차 행 목록"""
    if not STORES_PATH.exists():
        return []
    doc = json.loads(STORES_PATH.read_text("utf-8"))
    rows = []
    inv = {v: k for k, v in METHOD.items()}
    for s in doc["shops"]:
        for no, m in s["wins"]:
            rows.append({"round": no, "id": s["id"], "name": s["name"], "addr": s["addr"], "region": s.get("region"),
                         "gugun": s.get("gugun"), "lat": s.get("lat"), "lng": s.get("lng"), "method": inv.get(m)})
    return rows


def count_ok(rows: list[dict], draws: dict[int, dict], no: int) -> bool:
    return len(rows) == draws[no]["first"]["winners"]


def build(rows: list[dict], now: dt.datetime) -> dict:
    shops: dict[str, dict] = {}
    for r in sorted(rows, key=lambda r: r["round"]):
        s = shops.setdefault(r["id"], {"id": r["id"], "wins": []})
        # 상호·주소·좌표는 가장 최근 회차 값
        for k in ("name", "addr", "region", "gugun"):
            if r.get(k):
                s[k] = r[k]
        if r["id"] in ONLINE_IDS:
            s["online"] = True
        elif r.get("lat") and r.get("lng") and 33 < float(r["lat"]) < 39 and 124 < float(r["lng"]) < 132:
            s["lat"] = round(float(r["lat"]), 6)  # 국내 범위 밖 좌표(원본 오류)는 지도에서 빼고 순위에만 남김
            s["lng"] = round(float(r["lng"]), 6)
        s["wins"].append([r["round"], METHOD.get(r.get("method") or "", "a")])
    rounds = sorted({r["round"] for r in rows})
    return {
        "updatedAt": now.isoformat(timespec="seconds"),
        "source": "동행복권 당첨 판매점 조회(selectLtWnShp)",
        "fromRound": START,
        "toRound": rounds[-1] if rounds else START,
        "shops": sorted(shops.values(), key=lambda s: s["id"]),
    }


def save(doc: dict) -> bool:
    body = "{\n" + ",\n".join(
        f' "{k}": ' + (json.dumps(v, ensure_ascii=False) if k != "shops" else
                       "[\n" + ",\n".join("  " + json.dumps(s, ensure_ascii=False, separators=(",", ":")) for s in v) + "\n ]")
        for k, v in doc.items()) + "\n}\n"
    old = STORES_PATH.read_text("utf-8") if STORES_PATH.exists() else ""
    # updatedAt만 바뀐 경우는 쓰지 않음
    strip = lambda t: "\n".join(l for l in t.splitlines() if not l.startswith(' "updatedAt"'))
    if strip(old) == strip(body):
        return False
    STORES_PATH.write_text(body, "utf-8")
    return True


def missing_rounds(rows: list[dict], draws: dict[int, dict]) -> list[int]:
    have: dict[int, int] = {}
    for r in rows:
        have[r["round"]] = have.get(r["round"], 0) + 1
    out = []
    for no, d in sorted(draws.items()):
        if no < START or d["status"] != "COMPLETE":
            continue
        if have.get(no, 0) != d["first"]["winners"]:
            out.append(no)
    return out


def run(now: dt.datetime, seed_from: str | None, max_rounds: int) -> int:
    draws = load_draws()
    if seed_from:
        src = json.loads(Path(seed_from).read_text("utf-8"))
        src_rows = [row_from_mirror(it) for it in (src["stores"] if isinstance(src, dict) else src) if int(it.get("rank", 0)) == 1]
        by: dict[int, list[dict]] = {}
        for r in src_rows:
            by.setdefault(r["round"], []).append(r)
        rows = []
        bad = []
        for no, rs in sorted(by.items()):
            if no in draws and count_ok(rs, draws, no):
                rows.extend(rs)
            else:
                bad.append(no)
        print(f"시드: {len(by)}개 회차 중 {len(by) - len(bad)}개 회차가 1등 당첨자 수와 일치해 반영, 불일치 {len(bad)}개 {bad[:10]}")
    else:
        rows = load_rows()

    todo = missing_rounds(rows, draws)
    fixed, failed = [], []
    for no in todo[-max_rounds:]:
        got = fetch(no)
        if got is None:
            failed.append(no)
        elif count_ok(got, draws, no):
            rows = [r for r in rows if r["round"] != no] + got
            fixed.append(no)
        else:
            failed.append(no)
            print(f"{no}회: 배출점 {len(got)}곳 ≠ 1등 {draws[no]['first']['winners']}명 → 다음 실행에서 다시")
        time.sleep(0.3)
    left = missing_rounds(rows, draws)
    changed = save(build(rows, now)) if rows else False
    print(f"배출점: 새로 채운 회차 {fixed}, 실패 {failed}, 남은 미수집 {len(left)}개{' ' + str(left[-5:]) if left else ''}, 파일 {'갱신' if changed else '변경 없음'}")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as f:
            f.write(f"\n### 1등 배출점\n- 새로 채운 회차: {fixed or '없음'}\n- 실패: {failed or '없음'}\n- 남은 미수집: {len(left)}개\n")
    return 0


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed-from", help="미러 stores.json 경로(공식 API 필드를 옮긴 형식)")
    ap.add_argument("--max", type=int, default=20, help="실행당 공식 API로 채울 최대 회차 수")
    a = ap.parse_args()
    sys.exit(run(dt.datetime.now(KST), a.seed_from, a.max))


if __name__ == "__main__":
    main()
