# 지민 가계부 — 멀티플랫폼 실행 및 AWS Lightsail 배포 가이드

단일 통합 서버(**Python + FastAPI + SQLite**)를 중심으로 **Windows Chrome**, **iPhone·iPad Safari PWA**, **macOS SwiftUI 네이티브 앱**이 실시간으로 동일한 가계부 데이터를 공유합니다.

---

## 1. AWS Lightsail 운영 배포 (`https://mc.jimindev.com` + Caddy 자동 HTTPS)

### 1) 사전 준비
- **DNS 설정**: `mc.jimindev.com`의 `A` 레코드를 Lightsail 인스턴스의 고정 퍼블릭 IP로 연결
- **Lightsail 방화벽(네트워킹)**:
  - **TCP `80` (HTTP)**: Let's Encrypt SSL 인증서 발급 및 HTTPS 자동 리다이렉트용 (필수)
  - **TCP `443` (HTTPS)** (및 선택적 UDP `443` HTTP/3)
  - 내부 API 포트 `8000`은 Caddy 뒤로 숨겨지므로 외부 방화벽에 열지 않아도 됩니다.

### 2) 서버 설치 및 실행 (Docker Hub `rema03/finance:latest` 사용)
```bash
sudo apt-get update && sudo apt-get install -y git docker.io docker-compose-v2
sudo usermod -aG docker $USER
# 재로그인 후 진행

git clone https://github.com/rema03/finance.git
cd finance
docker compose pull
docker compose up -d
```
- 실행 후 `https://mc.jimindev.com` 으로 접속하면 Caddy가 자동으로 SSL 인증서를 발급하고 가계부 화면이 열립니다.
- 최초 접속 시 **초기 잠금 비밀번호**를 웹 화면에서 바로 설정할 수 있습니다.
- SQLite DB(`finance.db`)와 백업(`backups/`)은 서버의 `./data` 폴더에 영속 보관됩니다.

### 3) 새 이미지 배포 업데이트
로컬 Mac에서 `linux/arm64` 이미지를 Docker Hub로 푸시한 뒤 서버에서:
```bash
cd ~/finance
git pull origin main
docker compose pull
docker compose up -d
```

### 4) 로그 및 상태 확인
```bash
docker compose ps
docker compose logs -f caddy
docker compose logs -f finance
```

---

## 2. 로컬 개발 및 테스트

### 1) 통합 서버 (`server/`)
```bash
cd server
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/pytest -v
.venv/bin/uvicorn app.asgi:app --reload --host 0.0.0.0 --port 8000
```

### 2) 웹 / PWA 클라이언트 (`web/`)
```bash
cd web
npm install
npm run typecheck
npm run build        # 빌드 결과물 web/dist 는 FastAPI 서버가 자동 서빙
# 개발 서버(HMR) 사용 시:
npm run dev          # http://localhost:5173 (/api -> 127.0.0.1:8000 프록시)
```

### 3) macOS 네이티브 앱 (`macos/`)
```bash
cd macos
swift test
./scripts/build-app.sh
open dist/JiminFinance.app
```
- 생성된 `macos/dist/JiminFinance.app`을 `/Applications` 폴더로 옮겨 일반 Mac 앱처럼 실행할 수 있습니다.

---

## 3. 클라이언트별 접속 방법

- **Windows Chrome**: `https://mc.jimindev.com` 접속 → 주소창 우측 **앱 설치** 버튼으로 데스크톱 웹앱 설치 가능 (행 더블클릭 수정 지원)
- **iPhone / iPad Safari**: `https://mc.jimindev.com` 접속 → **공유 버튼(□↑)** → **홈 화면에 추가**로 전체 화면 웹앱처럼 사용
- **macOS 네이티브 앱**: `JiminFinance.app` 실행 → 서버 주소에 `https://mc.jimindev.com` 입력 후 동일한 비밀번호로 로그인 (세션 토큰은 macOS Keychain에 저장)
