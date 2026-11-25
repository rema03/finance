# 지민 가계부 — AWS Lightsail 배포 & GitHub 연동 가이드

## 1. 로컬 개발 및 테스트 실행

```bash
npm install
npm test        # 도메인 로직, 원자적 저장, 인증 단위 테스트
npm run dev     # http://localhost:3000
```

---

## 2. AWS Lightsail 배포 방법 (Docker 권장)

### 1) Lightsail 인스턴스 준비
1. **Ubuntu 24.04 LTS** (또는 22.04) 인스턴스 생성 (최소 1GB RAM 이상 권장)
2. Lightsail 콘솔 → **네트워킹(Networking)** 방화벽에서 사용할 포트 허용:
   - 직접 테스트 시: `3000` (TCP)
   - 도메인 + HTTPS 운영 시: `80` (HTTP), `443` (HTTPS)

### 2) 서버에 Docker 및 코드 설치
```bash
sudo apt-get update && sudo apt-get install -y git docker.io docker-compose-v2
sudo usermod -aG docker $USER
# 재로그인 후 진행

git clone https://github.com/rema03/finance.git
cd finance
```

### 3) 실행
```bash
docker compose up -d --build
```
- 이제 `http://<Lightsail-퍼블릭-IP>:3000` 으로 접속할 수 있습니다.
- 최초 접속 시 **초기 잠금 비밀번호**를 웹 화면에서 바로 설정할 수 있습니다.
- 모든 가계부 데이터(`ledger.json`, `auth.json`, `backups/`)는 서버의 `./data` 디렉토리에 원자적으로 저장되며 컨테이너를 재빌드해도 유지됩니다.

### 4) 코드 업데이트 반영
```bash
cd ~/finance
git pull origin main
docker compose up -d --build
```

---

## 3. Docker 없이 Node.js + PM2로 직접 실행하는 방법

```bash
# Node.js 22 LTS 설치 후
git clone https://github.com/rema03/finance.git
cd finance
npm ci
npm run build

# PM2로 백그라운드 상시 실행
npm install -g pm2
pm2 start npm --name "jimin-finance" -- start
pm2 save
pm2 startup
```

---

## 4. iPhone · iPad 홈 화면 앱(PWA) 및 HTTPS 안내

- **HTTPS 설정 권장**: iPhone/iPad Safari의 PWA 기능과 보안 쿠키를 가장 안정적으로 사용하려면 도메인(또는 무료 DuckDNS 등)을 연결하고 **Caddy**로 자동 HTTPS를 적용하는 것을 권장합니다.
  ```caddyfile
  your-domain.example.com {
    reverse_proxy 127.0.0.1:3000
  }
  ```
- **iPhone / iPad 설치**: Safari로 접속 → **공유 버튼(□↑)** → **홈 화면에 추가**
- **Mac 설치**: Safari로 접속 → 상단 메뉴 **파일 → Dock에 추가**
