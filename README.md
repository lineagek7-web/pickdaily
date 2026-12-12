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

## 배포 상태 (2026-12-12)

- 도메인: 카페24 등록, 만료 2027-08-27 (자동연장 카드 미등록)
- DNS(카페24, nhi0408): `pickdaily.store` A → `185.199.108.153`, `www` CNAME → `lineagek7-web.github.io`
  - 카페24 DNS는 루트 A 레코드를 1개만 허용합니다. GitHub 권장 4개 중 1개만 넣은 상태이며 동작에는 문제 없습니다.
- GitHub: 공개 저장소 `pickdaily` 생성과 Pages 활성화는 Pickle의 GitHub 앱 권한(`createRepository`, `pages=write`)이 없어 사용자가 직접 해야 합니다.

## 배포 절차 (남은 단계)

1. GitHub → New repository → 이름 `pickdaily`, **Public**, README 없이 생성
2. 이 폴더 내용 전체를 `main` 브랜치 루트에 업로드 (Pickle이 대신 push 가능)
3. Settings → Pages → Source `Deploy from a branch` / `main` / `/ (root)` 저장
4. 몇 분 뒤 `https://pickdaily.store/` 접속 확인, `https://pickdaily.store/ads.txt`·`sitemap.xml` 확인
5. Settings → Pages → Custom domain에 `pickdaily.store`가 잡혔는지 확인하고 **Enforce HTTPS** 체크
6. Google Search Console에 도메인 등록 → sitemap 제출

> github.io 주소로 애드센스를 신청하면 `ads.txt`를 도메인 루트에 둘 수 없어 반려됩니다. **자체 도메인 + GitHub Pages** 조합이면 호스팅비 0원입니다.

## 승인 전에 남은 일

- `ads.txt`의 `pub-0000000000000000` → 실제 애드센스 게시자 ID
- `guide/...budget...html` 6번 "내 실제 계산" 표 — 실제 금액 3줄 이상
- 글마다 직접 찍은 사진 2~3장(공항 환전소, ATM 화면, 영수증, 그랩 화면). 남의 사진은 0장.
- `about.html`의 개인 경력 문구(베트남 방문 횟수·기간)는 사실과 맞는지 한 번 확인

## 글 25편 계획

`downloads/유튜브_애드센스_수익실행계획_20261212.md`의 5장 표를 참고. 카테고리는 ①환전·결제 ②경비·예산 ③이동·교통 ④현지 생활 ⑤정산·기록 5개로 고정합니다.
