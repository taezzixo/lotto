# 키·비밀값 목록 (값은 여기에 쓰지 않음)

| 이름 | 위치 | 필요 여부 | 용도 |
| --- | --- | --- | --- |
| `LOTTO_OFFICIAL_BASE` | GitHub Secrets | 선택(비상용) | 동행복권이 해외 IP를 막을 때 국내 릴레이 주소. 비워 두면 `https://www.dhlottery.co.kr`를 직접 호출 |
| `GH_TOKEN` | Cloudflare Worker 비밀값(Secret) | 권장 | Cloudflare Cron이 토요일 밤 GitHub 수집(`workflow_dispatch`)을 정시에 깨움. 없으면 GitHub 예약만으로 수집(몇 시간 지연 가능) |
| `VITE_KAKAO_JS_KEY` | Cloudflare 빌드 변수 | 명당 지도에 필요 | 카카오맵 JavaScript 키. 브라우저에 그대로 들어가는 공개 키라 비밀값이 아니고, 카카오에 등록한 사이트 주소에서만 동작. 없으면 지도 자리에 안내만 보이고 순위·판매점 정보는 정상 |
| `SITE_URL` | Cloudflare 빌드 변수 | 선택 | 운영 주소(예: `https://lotto.kth95280.workers.dev`). 있으면 sitemap·canonical 생성. 비밀값 아님 |

- 수집 출처(동행복권, smok95, Testrapod, gerosyab)는 모두 키가 필요 없습니다.
- 브라우저에 들어가는 키(`VITE_*`)는 없습니다.

## `GH_TOKEN` 만들고 넣기

1. GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token
   - Repository access: **Only select repositories** → `taezzixo/lotto`
   - Permissions → Repository permissions → **Actions: Read and write** (나머지는 기본값 그대로)
   - 만료일은 최대 1년. 만료되면 같은 방법으로 다시 만들어 교체
2. Cloudflare 대시보드 → Workers 및 Pages → `lotto` → 설정(Settings) → 변수 및 비밀(Variables and Secrets) → 추가
   - 유형 **Secret**, 이름 `GH_TOKEN`, 값 = 1번 토큰 → 배포
3. 확인: 같은 화면의 「트리거」(Triggers)에 Cron 2개(`*/10 12-14 * * SAT`, `7 0 * * SUN`)가 보이면 정상. 실행 기록은 Workers → `lotto` → 로그(Observability)에 `[cron] 건너뜀/수집 시작` 한 줄씩 남음

- 토큰은 이 저장소의 Actions 실행만 할 수 있고 코드를 고칠 수 없습니다.
- 이미 최신 회차가 확정 반영돼 있으면 GitHub를 부르지 않으므로 토요일 밤 실제 호출은 보통 1~3번입니다.

## `VITE_KAKAO_JS_KEY` 만들고 넣기 (1등 명당 지도)

**새로 만들 필요 없음**: 청약맵과 같은 카카오 앱(앱 ID 1577754 「카카맵」)의 JavaScript 키를 함께 씀(값은 Notion 「[청약맵] API 키 보관함」). 저장소가 공개라 키 값은 코드에 넣지 않고 Cloudflare 빌드 변수로만 넣는다. 이 경우 아래 1·4단계는 건너뛰고 2단계(도메인 추가)와 5단계만 하면 된다.

1. https://developers.kakao.com → 로그인 → 내 애플리케이션 → 애플리케이션 추가하기 (앱 이름 예: 로또 데이터 실험실)
2. 앱 설정 → 플랫폼 → Web 플랫폼 등록 → 사이트 도메인에 운영 주소(`https://lotto.kth95280.workers.dev`, 도메인을 사면 그 주소도)와 개발용 `http://localhost:5173`, `http://localhost:4173`
3. 제품 설정 → 카카오맵 → 사용 설정 켜기 (켜지 않으면 키가 있어도 지도가 안 뜸)
4. 앱 키 → JavaScript 키 복사
5. Cloudflare → Workers 및 Pages → `lotto` → 설정 → 빌드 → 변수(`SITE_URL`을 넣은 곳)에 `VITE_KAKAO_JS_KEY` = 4번 키 → 다시 배포
