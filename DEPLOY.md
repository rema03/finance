# 지민 가계부 — 멀티플랫폼 실행 및 AWS Lightsail 배포 가이드

단일 통합 서버(**Python + FastAPI + SQLite**)를 중심으로 **Windows Chrome**, **iPhone·iPad Safari PWA**, **macOS SwiftUI 네이티브 앱**이 실시간으로 동일한 가계부 데이터를 공유합니다.

---

## 1. 로컬 개발 및 테스트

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
- 실행 후 상단 서버 주소에 로컬(`http://127.0.0.1:8000`) 또는 Lightsail 주소를 입력하고 비밀번호로 로그인합니다.

---

## 2. AWS Lightsail 배포 (Docker 권장)

### 1) 인스턴스 및 방화벽 준비
- **Ubuntu 24.04 LTS** 인스턴스 생성 (1GB RAM 이상 권장)
- Lightsail 콘솔 → **네트워킹**에서 사용할 포트 허용:
  - 직접 테스트 시: `8000` (TCP)
  - 도메인 + HTTPS 운영 시: `80` (HTTP), `443` (HTTPS)

### 2) 설치 및 실행
```bash
sudo apt-get update && sudo apt-get install -y git docker.io docker-compose-v2
sudo usermod -aG docker $USER
# 재로그인 후 진행

git clone https://github.com/rema03/finance.git
cd finance
docker compose up -d --build
```
- `http://<Lightsail-퍼블릭-IP>:8000` 접속 후 최초 잠금 비밀번호를 설정합니다.
- SQLite DB(`finance.db`) 및 백업(`backups/`)은 서버의 `./data` 볼륨에 영속 보관됩니다.

### 3) 업데이트 반영
```bash
cd ~/finance
git pull origin main
docker compose up -d --build
```

---

## 3. HTTPS 설정 권장 (Caddy)

도메인(또는 무료 DuckDNS 등)을 연결하고 Caddy를 사용하면 자동 SSL 인증서로 HTTPS를 적용할 수 있습니다.

```caddyfile
finance.example.com {
    reverse_proxy 127.0.0.1:8000
}
```

---

## 4. 클라이언트별 접속 방법

- **Windows Chrome**: 배포된 주소로 접속 → 주소창 우측 **앱 설치** 버튼으로 데스크톱 웹앱 설치 가능 (행 더블클릭으로 빠른 수정 지원)
- **iPhone / iPad Safari**: Safari로 접속 → **공유 버튼(□↑)** → **홈 화면에 추가**로 사파리 앱(전체 화면 PWA)처럼 사용
- **macOS 네이티브 앱**: `JiminFinance.app` 실행 → 서버 주소 입력 후 동일한 비밀번호로 로그인 (세션 토큰은 macOS Keychain에 안전 보관)
