# 동계산 — 베트남 여행·환전 계산 사이트 (pickdaily.store 배포판)

2026-12-12 제작 / 같은 날 `pickdaily.store` 도메인 기준으로 정비.

## 들어 있는 것

| 파일 | 내용 |
|---|---|
| `index.html` | 홈. 계산기 4개 타일, 최근 가이드, 광고 자리 |
| `fx.html` | 환전 계산기(수수료·우대율 반영) + ATM 인출 원화 환산 (작동) |
| `budget.html` | 여행 경비 계산기 (인원·일수·스타일) (작동) |
| `split.html` | 더치페이 정산 계산기, 여행 공금 지갑 연결 (작동) |
| `guide/index.html` | 글 목록 |
| `guide/vietnam-trip-budget-3nights.html` | **콘텐츠 1편 완성본** (약 3,000자, 표 3개, FAQ 3개) |
| `about.html` / `contact.html` / `privacy.html` / `terms.html` | 승인 필수 4페이지. 문의 메일 `kwon980408@gmail.com` 반영 |
| `404.html` | 없는 주소 안내 페이지 (GitHub Pages가 자동 사용) |
| `assets/style.css` | 공통 스타일 (외부 폰트·CDN 없음) |
| `CNAME` | `pickdaily.store` — GitHub Pages 커스텀 도메인 |
| `robots.txt` / `sitemap.xml` | `https://pickdaily.store` 기준 |
| `ads.txt` | 승인 후 게시자 ID 교체 필요 (`pub-0000000000000000`) |

## 배포 상태 (2026-12-12 라이브)

- **사이트 주소: https://pickdaily.store** (HTTPS 인증서 발급 완료, Let's Encrypt, 만료 2027-03-12)
- 호스팅: GitHub Pages — 저장소 `lineagek7-web/pickdaily` (공개), 브랜치 `main` / `/ (root)`
- 도메인: 카페24 등록, 만료 2027-08-27 (자동연장 카드 미등록)
- DNS(카페24, nhi0408): `pickdaily.store` A → `185.199.108.153`, `www` CNAME → `lineagek7-web.github.io`(www는 apex로 301)
  - 카페24 DNS는 루트 A 레코드를 1개만 허용합니다. GitHub 권장 4개 중 1개만 넣은 상태이며 동작에는 문제 없습니다.
- `https_enforced`가 꺼져 있어 `http://pickdaily.store`도 열립니다. Settings → Pages에서 **Enforce HTTPS**를 체크하면 http가 https로 넘어갑니다.

## 검색엔진 등록 상태 (2026-12-12)

- **Google 서치콘솔**: 속성 `URL 접두어 https://pickdaily.store/` (계정 `lineagek7@gmail.com`), 2026-12-12 소유권 확인 완료.
  - 소유 확인 파일 `googleec793e85bb1a114a.html`은 저장소 루트에 **계속 두어야** 합니다(지워도 인증이 즉시 풀리진 않지만, 재확인 때 필요).
  - `sitemap.xml` 제출됨(상태 성공). 색인 생성 요청: `/`, `/fx.html`, 가이드 3편 + `vietnam-trip-budget-3nights.html`.
- **네이버 서치어드바이저**: 미등록. 원격 브라우저에서 네이버 로그인은 **불가** — 아이디/비밀번호는 영수증 퀵 캡차, QR 로그인은 앱 승인까지 마쳤는데도 `nid.naver.com`이 "이 환경에서는 로그인할 수 없어요 (이용약관에서 허용하지 않는 방식이거나 안전하지 않은 환경으로 의심돼요)"로 세션을 거부함(2026-12-12 확인, 재시도 반복 금지).
  - 다음 경로: 사용자가 **폰에서** `searchadvisor.naver.com` 로그인 → 사이트 등록 `https://pickdaily.store` → **HTML 태그** 방식 → `<meta name="naver-site-verification" content="...">` 한 줄을 받아 `index.html` `<head>`에 넣고 push → 폰에서 "확인". 그 뒤 사이트맵(`https://pickdaily.store/sitemap.xml`)·robots(`https://pickdaily.store/robots.txt`) 제출.

## 사이트 수정 후 배포

이 폴더에서 파일을 고친 뒤:

    git add -A && git commit -m "수정 내용" && git push origin main

1~2분 뒤 `https://pickdaily.store/`에 반영됩니다. 글을 추가하면 `sitemap.xml`과 `guide/index.html`도 같이 갱신하세요.

> github.io 주소로 애드센스를 신청하면 `ads.txt`를 도메인 루트에 둘 수 없어 반려됩니다. **자체 도메인 + GitHub Pages** 조합이면 호스팅비 0원입니다.

## 승인 전에 남은 일

- `ads.txt`의 `pub-0000000000000000` → 실제 애드센스 게시자 ID
- `guide/...budget...html` 6번 "내 실제 계산" 표 — 실제 금액 3줄 이상
- 글마다 직접 찍은 사진 2~3장(공항 환전소, ATM 화면, 영수증, 그랩 화면). 남의 사진은 0장.
- `about.html`의 개인 경력 문구(베트남 방문 횟수·기간)는 사실과 맞는지 한 번 확인

## 글 25편 계획

`downloads/유튜브_애드센스_수익실행계획_20261212.md`의 5장 표를 참고. 카테고리는 ①환전·결제 ②경비·예산 ③이동·교통 ④현지 생활 ⑤정산·기록 5개로 고정합니다.
