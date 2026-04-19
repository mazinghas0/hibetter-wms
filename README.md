# hibetter-wms

하이베러 WMS 재고 시뮬레이터입니다.

## Features

- 로케이션별 재고 `.xlsx` 업로드
- 다중 SKU 로케이션 표시
- SKU 단위 재고 이동
- 현재 세션 재고이동양식 `.xlsx` 다운로드
- Firebase Firestore 저장
- Vercel 배포

## Local Development

```bash
bun install
bun run dev
```

## Environment Variables

`.env.example`을 복사해서 아래 값을 채웁니다.

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`

## Build

```bash
bun run build
```

## Deploy

Vercel 프로젝트 환경변수에 Firebase 웹 앱 설정값을 등록한 뒤 배포합니다.
