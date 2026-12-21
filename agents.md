# AGENTS.md — 개인 가계부 멀티플랫폼 프로젝트 (`~/finance`) 코드 안내서

이 문서는 `~/finance` 저장소(`github.com/rema03/finance`)에서 작업하는 AI 코딩 에이전트(하위 모델 포함)를 위한 **마스터 아키텍처 명세서 및 구현 안내서**입니다. 코드를 작성하거나 수정할 때 반드시 이 문서의 구조, 스키마, API 계약, 함수 설계, 작업 규칙을 따르십시오.

---

## 1. 프로젝트 개요 및 타겟 플랫폼

### 1.1 목적
- 하나의 통합 백엔드 서버(**Python + FastAPI + SQLite**)를 단일 진실 원천(Single Source of Truth)으로 두고, 데스크톱 웹·모바일 웹앱·macOS 네이티브 앱에서 실시간으로 동일한 가계부 데이터를 관리합니다.
- 서버는 **AWS Lightsail** 인스턴스에서 가볍게 상시 구동되며, 빌드된 정적 웹 클라이언트(`web/dist`)를 FastAPI 서버가 함께 서빙하여 **단일 포트 · 단일 컨테이너/프로세스**로 운영합니다.

### 1.2 지원 환경 및 기술 스택

| 구분 | 대상 실행 환경 | 기술 스택 | 디렉토리 |
| :--- | :--- | :--- | :--- |
| **Server** | AWS Lightsail (Linux / Docker) 및 로컬 개발 | **Python 3.12+ (로컬 3.13), FastAPI, Uvicorn, Pydantic v2, 표준 `sqlite3`** | `server/` |
| **Web / PWA** | **Windows Chrome** 브라우저, **iPhone · iPad Safari 홈 화면 웹앱(PWA)** | **React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons** | `web/` |
| **macOS App** | **macOS 네이티브 데스크톱 앱** (macOS 14 Sonoma 이상) | **Swift 6, SwiftUI (`Package.swift` 기반 + `.app` 번들 스크립트), Keychain** | `macos/` |

### 1.3 로컬 개발 환경 참고 사항
- Python 가상환경은 글로벌 환경을 오염시키지 않도록 반드시 `python3 -m venv server/.venv`로 생성하고 `server/.venv/bin/pip`, `server/.venv/bin/pytest`를 사용합니다 (`uv` 미설치 환경 대응).
- Node.js / `npm`은 `web/` 디렉토리 내에서 실행합니다.
- macOS 앱은 코딩 에이전트가 `.xcodeproj` 바이너리 프로젝트 파일을 편집하다 손상시키는 문제를 방지하기 위해 **Swift Package Manager (`macos/Package.swift`) + 앱 번들 생성 스크립트 (`macos/scripts/build-app.sh`)** 구조를 사용합니다.

---

## 2. 모노레포 디렉토리 및 파일 구성

### 2.1 목표 디렉토리 트리

```text
finance/
├── agents.md                         # 본 설계 및 에이전트 작업 안내서
├── .gitignore                        # Python venv, node_modules, .build, data/, *.db 제외
├── .env.example                      # 서버 환경변수 예시
├── Dockerfile                        # 멀티스테이지 빌드 (1단계: web Vite 빌드 → 2단계: Python FastAPI 런타임)
├── docker-compose.yml                # Lightsail 배포용 (./data:/app/data 볼륨 마운트)
├── DEPLOY.md                         # AWS Lightsail 배포 및 클라이언트 연결 가이드
│
├── server/                           # [백엔드] Python + FastAPI + SQLite
│   ├── pyproject.toml                # pytest 설정 및 메타데이터
│   ├── requirements.txt              # fastapi, uvicorn[standard], pydantic, httpx, pytest
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py                   # FastAPI 앱 팩토리, CORS, API 라우터 등록, web/dist 정적 서빙
│   │   ├── config.py                 # 환경변수 로드 (DB 경로, 포트, APP_PASSWORD, AUTH_SECRET 등)
│   │   ├── db.py                     # SQLite 커넥션 팩토리(PRAGMA 강제), 트랜잭션 컨텍스트, 마이그레이션
│   │   ├── seed.py                   # 한국인 표준 가계부 초기 범주·결제수단 시드 데이터 주입
│   │   ├── security.py               # scrypt 해싱, HMAC-SHA256 토큰 발급/검증, 쿠키+Bearer 통합 인증
│   │   ├── schemas.py                # Pydantic 요청/응답 DTO (camelCase JSON 직렬화 지원)
│   │   ├── domain/
│   │   │   ├── __init__.py
│   │   │   ├── validators.py         # 윤년/월말 날짜 검증, 쉼표 금액 파싱, 메모 기본값, 수입/지출 규칙 검증
│   │   │   └── calculator.py         # 일요일 시작 소비달력 격자 계산, 월별 결산 집계 순수 함수
│   │   ├── repositories/
│   │   │   ├── __init__.py
│   │   │   └── ledger_repo.py        # SQLite CRUD, 범주/결제수단 이름 변경 및 이관 삭제 트랜잭션, 백업/복원
│   │   └── routers/
│   │       ├── __init__.py
│   │       ├── health.py             # GET /api/v1/health
│   │       ├── auth.py               # GET/POST /api/v1/auth/*
│   │       ├── ledger.py             # GET /api/v1/ledger, GET /api/v1/summary, GET /api/v1/calendar
│   │       ├── transactions.py       # GET/POST/PATCH/DELETE /api/v1/transactions
│   │       ├── categories.py         # GET/POST/PATCH/DELETE /api/v1/categories
│   │       ├── payment_methods.py    # GET/POST/PATCH/DELETE /api/v1/payment-methods
│   │       └── backup.py             # GET /api/v1/backup/export, POST /api/v1/backup/import
│   └── tests/
│       ├── conftest.py               # 임시 SQLite DB fixture 및 FastAPI TestClient
│       ├── test_validators_calc.py   # 날짜/윤년/금액/달력/결산 단위 테스트
│       ├── test_auth.py              # 초기 비밀번호 설정, 로그인(쿠키 & Bearer), 잠금 제한 테스트
│       └── test_api_integration.py   # 거래 CRUD, 수입↔지출 전환, 범주/결제수단 무결성·이관, 백업/복원 통합 테스트
│
├── web/                              # [웹/PWA 클라이언트] Windows Chrome & iOS/iPadOS Safari
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts                # 개발 시 /api -> http://127.0.0.1:8000 프록시, 빌드 출력 dist/
│   ├── index.html                    # 한글 메타태그, PWA manifest, apple-touch-icon, viewport-fit=cover
│   ├── public/
│   │   ├── manifest.webmanifest
│   │   ├── sw.js                     # /api/* 캐시 제외, 정적 셸만 캐시
│   │   └── icons/                    # apple-touch-icon.png(180), icon-192.png, icon-512.png, icon.svg
│   └── src/
│       ├── main.tsx
│       ├── App.tsx
│       ├── index.css                 # 디자인 토큰, tabular-nums, Malgun Gothic/Apple SD Gothic Neo 폴백, Safe Area
│       ├── api/
│       │   └── client.ts             # /api/v1/* 호출 래퍼 및 에러 처리
│       ├── domain/                   # 타입 정의 및 프론트엔드 즉시 포맷팅/필터/집계 헬퍼
│       │   ├── types.ts
│       │   ├── validation.ts
│       │   └── ledger-logic.ts
│       └── components/
│           ├── AuthGate.tsx
│           ├── LedgerApp.tsx
│           ├── YearMonthBar.tsx
│           ├── DashboardView.tsx
│           ├── TransactionModal.tsx
│           ├── CalendarView.tsx
│           ├── SummaryView.tsx
│           ├── ManagementView.tsx
│           └── SettingsBackupView.tsx
│
└── macos/                            # [macOS 네이티브 앱] Swift + SwiftUI
    ├── Package.swift                 # JiminFinanceCore(라이브러리), JiminFinanceMac(실행), JiminFinanceCoreTests
    ├── Resources/
    │   └── Info.plist                # 앱 번들 메타데이터
    ├── scripts/
    │   └── build-app.sh              # swift build -c release 후 JiminFinance.app 번들 생성 스크립트
    ├── Sources/
    │   ├── JiminFinanceCore/
    │   │   ├── Models.swift          # Codable DTO (Transaction, CategoryTree, MonthlySummary, CalendarMonth 등)
    │   │   ├── Validation.swift      # 날짜(윤년)·쉼표 금액 파싱·포맷팅 유틸
    │   │   ├── KeychainStore.swift   # 서버 URL 및 Bearer 세션 토큰 저장/조회/삭제
    │   │   ├── APIClient.swift       # URLSession async/await 기반 /api/v1 클라이언트
    │   │   └── LedgerViewModel.swift # @MainActor @Observable 상태 관리 (연/월, 대시보드, 달력, 결산, 관리)
    │   └── JiminFinanceMac/
    │       ├── JiminFinanceApp.swift # @main App, NSApplication.setActivationPolicy(.regular), 메뉴 단축키(⌘N, ⌘R)
    │       ├── ConnectionAuthView.swift # 서버 URL 설정 + 초기 비밀번호 설정/로그인 화면
    │       ├── MainSplitView.swift   # NavigationSplitView 사이드바 + 상단 연/월 툴바
    │       ├── DashboardTableView.swift # 요약 카드 3종 + macOS Table(행 더블클릭 수정, 컨텍스트 메뉴)
    │       ├── TransactionSheet.swift   # 거래 추가/수정 시트 (수입↔지출, 고정↔변동 전환)
    │       ├── CalendarGridView.swift   # 일요일 시작 7열 달력 + 우측 일별 상세 내역 인스펙터
    │       ├── SummaryReportView.swift  # 월별 결산 리포트 (대분류·소분류·결제수단 내림차순)
    │       └── ManagementSettingsView.swift # 범주/결제수단 관리(이관 삭제 시트 포함) 및 JSON 백업/복원
    └── Tests/
        └── JiminFinanceCoreTests/
            └── CoreLogicTests.swift  # DTO 디코딩, 금액 파싱, 윤년 검증, URL 정규화 단위 테스트
```

### 2.2 기존 루트 Next.js 코드 이관 및 정리 지침 (중요)
현재 저장소 루트에는 이전 버전의 Next.js 단일 앱 파일(`package.json`, `next.config.ts`, `postcss.config.mjs`, `vitest.config.ts`, `src/`, `public/`)이 존재합니다. 리팩터링 시 다음 순서로 정리합니다:
1. **재사용 자산 이관**:
   - `public/icons/*`, `public/manifest.webmanifest`, `public/sw.js` → `web/public/`으로 이동
   - `src/components/*` (`PwaRegistrar`는 `main.tsx`에 통합), `src/domain/*`, `src/app/globals.css` → `web/src/`로 이동 후 API 경로를 `/api/v1/...`에 맞게 수정 (`"use client"` 지시어 제거)
2. **루트 레거시 제거**:
   - 이관 완료 후 루트의 `src/`, `public/`, `package.json`, `package-lock.json`, `next.config.ts`, `postcss.config.mjs`, `tsconfig.json`, `vitest.config.ts`, `.next/`를 제거하여 루트가 깔끔한 모노레포 루트가 되도록 정리합니다.

---

## 3. 핵심 도메인 및 기능 요구사항

모든 클라이언트(`web/`, `macos/`)와 서버(`server/`)는 아래 도메인 규칙을 동일하게 만족해야 합니다.

1. **다년도 연/월 탐색**
   - 특정 연도에 고정하지 않고 모든 연(`1900`~`2100`)과 월(`1`~`12`)을 자유롭게 전환·탐색할 수 있어야 합니다.
2. **월별 대시보드**
   - 해당 월의 `수입 합계`, `지출 합계`(고정/변동 소계 포함), `순수지(수입 - 지출)` 요약 카드 3종 표시
   - 거래 목록 조회(날짜 오름차순 정렬, 동률 시 생성 시각/ID 순), 필터(전체/지출/수입/고정지출/변동지출), 검색, 추가, 수정(**테이블/목록 더블클릭 포함**), 삭제, 새로고침
3. **거래 기록 (수입 / 지출)**
   - 공통 필드: 고유 ID(`UUID` 문자열), 유형(`income` | `expense`), 날짜(`year`, `month`, `day`), 대분류(`majorCategory`), 소분류(`minorCategory`), 내용(`memo`, 공란 또는 공백만 입력 시 `"내용 없음"`으로 정규화), 금액(`amount`, `0` 이상 정수)
   - 지출 전용 필드: 결제수단(`paymentMethod`), 지출 성격(`expenseKind`: `"fixed"`=고정지출 | `"variable"`=변동지출)
   - 전환 유연성: 거래 수정 시 **`수입 ↔ 지출`**, **`고정지출 ↔ 변동지출`** 전환을 완벽 지원합니다. 지출에서 수입으로 전환 시 기존 `paymentMethod`와 `expenseKind`는 반드시 `NULL`(`undefined`)로 정리합니다.
   - 입력 유효성 검증: 윤년 포함 월별 실제 말일 검증(`2024-02-29` 허용, `2026-02-29` 거부), 천 단위 쉼표(`,`) 포함 문자열 금액 파싱, 음수/소수/비숫자 거부
4. **범주(카테고리) 관리 (`대분류 > 소분류`)**
   - 수입/지출 각각의 `대분류 > 소분류` 계층 추가, 조회, **이름 변경(연결된 거래 자동 일괄 반영)**, 삭제
   - 최소 유지 규칙: 수입과 지출 각각 최소 1개 이상의 대분류가 유지되어야 하며, 각 대분류는 최소 1개 이상의 소분류를 가져야 합니다.
   - **무결성 보호 및 이관 삭제**: 기존 거래에서 사용 중인 대분류/소분류를 그냥 삭제 요청하면 `409 Conflict` (`code: "CATEGORY_IN_USE"`)로 차단합니다. 단, 요청에 이관 대상 범주(`migrateTo: { majorCategory, minorCategory }`)를 함께 전달하면 단일 트랜잭션으로 연결 거래를 모두 이관한 뒤 안전하게 삭제합니다.
5. **결제수단(`지출구분`) 동적 관리**
   - 결제수단 추가, 조회, **이름 변경(연결된 지출 거래 자동 일괄 반영)**, 삭제
   - 최소 1개 이상의 결제수단을 유지해야 하며, 사용 중인 결제수단은 `409 Conflict` (`code: "PAYMENT_METHOD_IN_USE"`)로 차단하거나 `migrateTo` 결제수단으로 일괄 이관 후 삭제합니다.
6. **소비달력 (Calendar View)**
   - **일요일 시작(일=0 ~ 토=6)** 기준 월간 7열 달력 격자 표시
   - 날짜별 `고정지출(fixedExpense)`, `변동지출(variableExpense)`, `일 지출 합계(expenseTotal)`, `일 수입 합계(incomeTotal)` 표시 및 날짜 선택 시 해당 일의 수입/지출 전체 상세 내역 조회·수정·바로 추가 지원
7. **월별 결산 (Summary)**
   - 월간 수입 합계, 지출 합계, 순수지 및 고정지출/변동지출 합계·비율 요약
   - 지출 기준 `대분류`별 합계, `소분류(대분류 > 소분류)`별 합계, `결제수단`별 합계 및 수입 기준 `대분류`별 합계 (**금액 내림차순**, 금액 동률 시 이름 가나다순 정렬)
8. **백업 및 복원**
   - 전체 가계부 데이터를 JSON으로 내보내기(Export) 및 가져오기(Import) 지원
   - 가져오기(파괴적 복원) 실행 직전 반드시 현재 SQLite DB를 백업 디렉토리(`data/backups/`)에 먼저 백업한 뒤 단일 트랜잭션으로 복원합니다.

---

## 4. SQLite 데이터베이스 설계 (`server/`)

### 4.1 커넥션 PRAGMA 필수 규칙
Python `sqlite3`에서 `PRAGMA foreign_keys`와 `busy_timeout`은 **커넥션을 열 때마다 초기화**됩니다. 따라서 `db.py`의 `get_connection()`은 커넥션 생성 직후 반드시 아래 PRAGMA를 실행해야 합니다.

```sql
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
PRAGMA synchronous = NORMAL;
-- DB 초기화 시 1회(영구 적용):
PRAGMA journal_mode = WAL;
```

### 4.2 테이블 DDL 스키마

```sql
CREATE TABLE IF NOT EXISTS schema_meta (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
-- 초기값: ('schema_version', '1')

CREATE TABLE IF NOT EXISTS auth_config (
    id            INTEGER PRIMARY KEY CHECK (id = 1),
    password_hash TEXT NOT NULL,
    session_secret TEXT NOT NULL,
    updated_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    type        TEXT NOT NULL CHECK (type IN ('income', 'expense')),
    major       TEXT NOT NULL,
    minor       TEXT NOT NULL,
    major_order INTEGER NOT NULL DEFAULT 0,
    minor_order INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL,
    UNIQUE (type, major, minor)
);

CREATE TABLE IF NOT EXISTS payment_methods (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL UNIQUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transactions (
    id                TEXT PRIMARY KEY, -- UUID v4
    type              TEXT NOT NULL CHECK (type IN ('income', 'expense')),
    year              INTEGER NOT NULL CHECK (year BETWEEN 1900 AND 2100),
    month             INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
    day               INTEGER NOT NULL CHECK (day BETWEEN 1 AND 31),
    category_id       INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
    memo              TEXT NOT NULL DEFAULT '내용 없음',
    amount            INTEGER NOT NULL CHECK (amount >= 0),
    payment_method_id INTEGER REFERENCES payment_methods(id) ON DELETE RESTRICT,
    expense_kind      TEXT CHECK (expense_kind IN ('fixed', 'variable')),
    created_at        TEXT NOT NULL,
    updated_at        TEXT NOT NULL,
    CHECK (
        (type = 'income' AND payment_method_id IS NULL AND expense_kind IS NULL)
        OR
        (type = 'expense' AND payment_method_id IS NOT NULL AND expense_kind IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_transactions_ym_day
    ON transactions (year, month, day, created_at);
CREATE INDEX IF NOT EXISTS idx_transactions_category
    ON transactions (category_id);
CREATE INDEX IF NOT EXISTS idx_transactions_payment_method
    ON transactions (payment_method_id);
```

> **설계 포인트**: `transactions`가 `category_id`와 `payment_method_id`를 외래키(`ON DELETE RESTRICT`)로 참조하므로, 범주나 결제수단의 이름을 변경할 때 `categories` 또는 `payment_methods` 테이블만 `UPDATE`하면 연결된 모든 거래 조회 결과에 즉시 반영되며, 사용 중인 항목의 실수 삭제가 DB 엔진 레벨에서도 원천 차단됩니다. (단, 서비스 계층에서도 `transactions.type == categories.type` 일치 여부를 반드시 검증합니다.)

### 4.3 초기 시드(Seed) 프리셋
DB 최초 생성 시 `categories`와 `payment_methods`가 비어 있으면 한국인 표준 프리셋을 자동 삽입합니다.
- **수입(`income`)**:
  - `근로소득` > `급여`, `상여/인센티브`, `부업/프리랜서`
  - `금융/기타수입` > `이자/배당`, `용돈/선물`, `중고판매/환급`, `기타수입`
- **지출(`expense`)**:
  - `식비` > `식료품`, `외식`, `카페/간식`, `배달`
  - `주거/통신` > `월세/관리비`, `공과금`, `통신/인터넷`, `구독서비스`
  - `교통/차량` > `대중교통`, `택시`, `주유/유지비`
  - `생활/쇼핑` > `생필품`, `의류/미용`, `가전/가구`
  - `건강/의료` > `병원/약국`, `운동/건강식품`
  - `문화/여가` > `여행/숙박`, `영화/도서/취미`, `모임/경조사`
  - `교육/자기계발` > `강의/도서`, `자격증/학습`
  - `저축/투자` > `적금/예금`, `투자`, `비상금`
  - `기타지출` > `기타`
- **결제수단**: `신용카드`, `체크카드`, `현금`, `계좌이체`, `간편결제`

---

## 5. 통합 REST API 계약 (`/api/v1`) 및 인증 규격

### 5.1 듀얼 인증 방식 (웹 쿠키 + macOS Bearer 토큰 동시 지원)
1. **비밀번호 소스 우선순위**:
   - 환경변수 `APP_PASSWORD`가 설정되어 있으면 `mode = "env"`로 동작합니다.
   - 미설정 시 SQLite `auth_config` 테이블의 `scrypt` 해시를 사용(`mode = "file"`)하며, 아직 레코드가 없으면 `mode = "setup_required"`를 반환해 최초 접속 시 비밀번호(4~100자)를 설정하게 합니다.
2. **토큰 발급 및 검증**:
   - 로그인 또는 초기 설정 성공 시 유효기간 30일의 HMAC-SHA256 서명 토큰(`base64url(payload).base64url(sig)`)을 발급합니다.
   - 응답 JSON에 `{ "authenticated": true, "token": "<token>", "expiresAt": "..." }`를 반환(**macOS 앱은 Keychain에 저장**)함과 동시에, `Set-Cookie: jimin_finance_session=<token>; HttpOnly; Path=/; Max-Age=2592000; SameSite=Lax` 헤더를 설정합니다(**웹/PWA 브라우저 자동 사용**).
   - 쿠키의 `Secure` 플래그는 `X-Forwarded-Proto: https` 이거나 요청 스킴이 `https`일 때만 활성화하여 로컬/Lightsail HTTP IP 테스트와 HTTPS 도메인 운영을 모두 지원합니다.
   - 보호된 API 요청 검증 순서: `Authorization: Bearer <token>` 헤더가 있으면 우선 검증하고, 없으면 `jimin_finance_session` 쿠키를 검증합니다.
   - 브루트포스 방지: IP당 연속 10회 비밀번호 실패 시 60초간 `429 Too Many Requests`를 반환합니다.

### 5.2 공통 JSON 직렬화 및 에러 응답 규격
- 모든 요청/응답 JSON 필드명은 클라이언트(TypeScript / Swift `Codable`) 일관성을 위해 **camelCase**를 사용합니다 (`majorCategory`, `minorCategory`, `paymentMethod`, `expenseKind`, `createdAt`, `updatedAt`).
- 에러 응답 표준 형식:
  ```json
  {
    "error": "사용자에게 그대로 보여줄 수 있는 자연스러운 한국어 오류 메시지",
    "code": "CATEGORY_IN_USE"
  }
  ```
  - 주요 상태 코드: `400`(유효성 오류), `401`(`UNAUTHORIZED` / `SETUP_REQUIRED`), `404`(`NOT_FOUND`), `409`(`CATEGORY_IN_USE` / `PAYMENT_METHOD_IN_USE` / `DUPLICATE_NAME`), `429`(`RATE_LIMITED`)

### 5.3 엔드포인트 명세표

| Method | Path | 인증 | 설명 및 주요 입출력 |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/v1/health` | 불필요 | `{ "ok": true, "service": "jimin-finance-api", "timestamp": "..." }` |
| `GET` | `/api/v1/auth/status` | 불필요 | `{ "authenticated": bool, "mode": "env" \| "file" \| "setup_required" }` |
| `POST` | `/api/v1/auth/setup` | 불필요 | Body: `{ "password": "..." }` → 초기 비밀번호 설정 + 토큰 반환 & 쿠키 설정 |
| `POST` | `/api/v1/auth/login` | 불필요 | Body: `{ "password": "..." }` → 로그인 + 토큰 반환 & 쿠키 설정 |
| `POST` | `/api/v1/auth/logout` | 불필요 | 세션 쿠키 만료 처리 (`{ "ok": true }`) |
| `PATCH` | `/api/v1/auth/password` | 필수 | Body: `{ "currentPassword": "...", "newPassword": "..." }` (`mode == "file"` 전용) |
| `GET` | `/api/v1/ledger` | 필수 | 전체 스냅샷 `{ "store": { "schemaVersion": 1, "updatedAt", "categories", "paymentMethods", "transactions" } }` |
| `GET` | `/api/v1/transactions` | 필수 | Query: `?year=2026&month=12` (생략 시 전체) → `{ "transactions": [...] }` |
| `POST` | `/api/v1/transactions` | 필수 | Body: `TransactionInput` → `201` `{ "transaction": {...}, "store": {...} }` |
| `PATCH` | `/api/v1/transactions/{tx_id}` | 필수 | Body: `TransactionInput` → `{ "transaction": {...}, "store": {...} }` |
| `DELETE` | `/api/v1/transactions/{tx_id}` | 필수 | `{ "deleted": {...}, "store": {...} }` |
| `GET` | `/api/v1/summary` | 필수 | Query: `?year=2026&month=12` → `MonthlySummary` 반환 |
| `GET` | `/api/v1/calendar` | 필수 | Query: `?year=2026&month=12` → `CalendarMonth` 반환 |
| `POST` | `/api/v1/categories/major` | 필수 | Body: `{ "type", "major", "initialMinor"?: "기타" }` → `{ "store", "affectedTransactions": 0 }` |
| `POST` | `/api/v1/categories/minor` | 필수 | Body: `{ "type", "major", "minor" }` → `{ "store", "affectedTransactions": 0 }` |
| `PATCH` | `/api/v1/categories/major` | 필수 | Body: `{ "type", "oldMajor", "newMajor" }` → `{ "store", "affectedTransactions": N }` |
| `PATCH` | `/api/v1/categories/minor` | 필수 | Body: `{ "type", "major", "oldMinor", "newMinor" }` → `{ "store", "affectedTransactions": N }` |
| `DELETE` | `/api/v1/categories/major` | 필수 | Body: `{ "type", "major", "migrateTo"?: { "majorCategory", "minorCategory" } }` |
| `DELETE` | `/api/v1/categories/minor` | 필수 | Body: `{ "type", "major", "minor", "migrateTo"?: { "majorCategory", "minorCategory" } }` |
| `POST` | `/api/v1/payment-methods` | 필수 | Body: `{ "name" }` → `{ "store", "affectedTransactions": 0 }` |
| `PATCH` | `/api/v1/payment-methods` | 필수 | Body: `{ "oldName", "newName" }` → `{ "store", "affectedTransactions": N }` |
| `DELETE` | `/api/v1/payment-methods` | 필수 | Body: `{ "name", "migrateTo"?: "..." }` → `{ "store", "affectedTransactions": N }` |
| `GET` | `/api/v1/backup/export` | 필수 | `Content-Disposition: attachment` JSON 백업 다운로드 |
| `POST` | `/api/v1/backup/import` | 필수 | Body: `{ "data": LedgerStoreJson }` → SQLite 파일 백업 후 복원 `{ "store", "backupCreated": true }` |

### 5.4 FastAPI 정적 웹(`web/dist`) 서빙 우선순위 규칙
1. `/api/v1/...` 라우터를 최우선 등록합니다.
2. `/api` 또는 `/api/...`로 시작하는 미등록 경로는 절대 `index.html`로 폴백하지 않고 JSON `404`를 반환합니다.
3. `web/dist` 디렉토리가 존재할 경우, 요청 경로에 해당하는 실제 파일(`assets/*`, `icons/*`, `manifest.webmanifest`, `sw.js`)이 있으면 해당 정적 파일을 서빙하고, 그 외 경로는 SPA 진입점인 `web/dist/index.html`을 서빙합니다.

---

## 6. 계층별 모듈 및 핵심 함수 구성

하위 모델은 각 파일에 아래 핵심 함수와 책임을 구현하십시오.

### 6.1 `server/` (Python + FastAPI + SQLite)

1. **`server/app/config.py`**
   - `Settings` 데이터클래스: `db_path: Path` (기본 `./data/finance.db`), `backup_dir: Path` (`./data/backups`), `web_dist_dir: Path` (`../web/dist`), `app_password: str | None`, `auth_secret: str | None`, `port: int = 8000`, `cors_origins: list[str]`
   - `get_settings() -> Settings`

2. **`server/app/db.py`**
   - `connect_db(db_path: Path) -> sqlite3.Connection`: `row_factory = sqlite3.Row`, `PRAGMA foreign_keys = ON`, `PRAGMA busy_timeout = 5000`, `PRAGMA synchronous = NORMAL` 적용
   - `transaction(conn: sqlite3.Connection) -> Iterator[sqlite3.Cursor]`: 컨텍스트 매니저 (`BEGIN IMMEDIATE` → 성공 시 `COMMIT`, 예외 시 `ROLLBACK`)
   - `init_db(db_path: Path) -> None`: 디렉토리 생성, `PRAGMA journal_mode = WAL`, DDL 실행, `schema_meta` 초기화, 시드 데이터 주입(`seed_defaults_if_empty`), 세션 시크릿 초기화
   - `backup_sqlite_file(conn: sqlite3.Connection, backup_dir: Path, reason: str) -> Path`: `VACUUM INTO` 또는 `conn.backup()`을 사용해 온라인 안전 백업 파일 생성

3. **`server/app/domain/validators.py`** (DB/HTTP 의존성 없는 순수 함수)
   - `is_leap_year(year: int) -> bool`
   - `get_days_in_month(year: int, month: int) -> int`
   - `validate_date(year: int, month: int, day: int) -> tuple[int, int, int]` (실패 시 `DomainValidationError(message, code)` 발생)
   - `parse_amount(raw: int | str) -> int` (쉼표 허용, 음수/소수/문자/빈값 거부, 0 이상 정수 반환)
   - `normalize_memo(raw: str | None) -> str` (공백 제거 후 비어 있으면 `"내용 없음"` 반환)
   - `normalize_label(raw: str, field_label: str) -> str` (연속 공백 단일화, 1~40자 검증)

4. **`server/app/domain/calculator.py`** (순수 집계 함수)
   - `calculate_monthly_summary(transactions: list[TransactionDTO], year: int, month: int) -> MonthlySummaryDTO`
     - 수입/지출/순수지, 고정/변동 지출 합계, 대분류별·소분류(`"대분류 > 소분류"`)별·결제수단별·수입 대분류별 합계 및 비율 계산 (금액 내림차순)
   - `build_calendar_month(transactions: list[TransactionDTO], year: int, month: int) -> CalendarMonthDTO`
     - 일요일 시작(`(date(year, month, 1).weekday() + 1) % 7`, 일=0 ~ 토=6) 기준 주 단위 2차원 배열 생성, 일별 고정/변동/지출합계/수입합계/거래목록 매핑

5. **`server/app/security.py`**
   - `hash_password(password: str) -> str` / `verify_password(password: str, stored_hash: str) -> bool` (`hashlib.scrypt` + `hmac.compare_digest`)
   - `create_session_token(secret: str, ttl_seconds: int = 2592000) -> tuple[str, str]` (`(token, expires_at_iso)`)
   - `verify_session_token(token: str | None, secret: str) -> bool`
   - `require_auth(request: Request) -> None`: FastAPI Dependency (`Bearer` 헤더 우선, 쿠키 폴백, 미인증 시 `401`)
   - `RateLimiter`: IP별 로그인 실패 횟수 추적 및 60초 잠금

6. **`server/app/repositories/ledger_repo.py`** (`LedgerRepository` 클래스)
   - `get_full_store() -> LedgerStoreDTO`: 범주 트리(`income`/`expense`), 결제수단 목록, 날짜순 정렬된 전체 거래 반환
   - `list_transactions(year: int | None = None, month: int | None = None) -> list[TransactionDTO]`
   - `create_transaction(data: TransactionInputDTO) -> TransactionDTO`
   - `update_transaction(tx_id: str, data: TransactionInputDTO) -> TransactionDTO` (`수입 ↔ 지출`, `고정 ↔ 변동` 전환 처리)
   - `delete_transaction(tx_id: str) -> TransactionDTO`
   - `add_major_category(...)`, `add_minor_category(...)`, `rename_major_category(...)`, `rename_minor_category(...)`
   - `delete_major_category(type, major, migrate_to=None) -> int`: 사용 중 거래 수 확인 후 `migrate_to` 없으면 `CategoryInUseError`(`409`), 있으면 단일 트랜잭션으로 `transactions.category_id` 이관 후 삭제
   - `delete_minor_category(type, major, minor, migrate_to=None) -> int`: 대분류 내 마지막 1개 소분류 삭제 방지 + 이관 삭제
   - `add_payment_method(...)`, `rename_payment_method(...)`, `delete_payment_method(name, migrate_to=None) -> int`
   - `import_store_json(raw_payload: dict) -> tuple[LedgerStoreDTO, Path]`: 레거시/누락 필드 보정 검증 → `backup_sqlite_file()` 실행 → 단일 트랜잭션으로 기존 테이블 교체 삽입

### 6.2 `web/` (React + TypeScript + Vite + Tailwind CSS PWA)

1. **`web/src/api/client.ts`**
   - 모든 요청을 `/api/v1/...`로 호출하며 `credentials: "include"`를 기본 설정합니다.
   - 주요 함수: `fetchAuthStatus()`, `setupPassword()`, `loginWithPassword()`, `logoutSession()`, `changePassword()`, `fetchLedgerStore()`, `createTransaction()`, `updateTransaction()`, `deleteTransaction()`, `addMajorCategory()`, `addMinorCategory()`, `renameMajorCategory()`, `renameMinorCategory()`, `deleteMajorCategory()`, `deleteMinorCategory()`, `addPaymentMethod()`, `renamePaymentMethod()`, `deletePaymentMethod()`, `importBackupJson()`, `getBackupDownloadUrl()`
2. **플랫폼별 필수 UI/UX 규칙**
   - **Windows Chrome**: 폰트 스택에 `"Malgun Gothic", "맑은 고딕"` 폴백 포함, 슬림 커스텀 스크롤바 유지, 데스크톱 테이블 행 더블클릭(`onDoubleClick`)으로 즉시 수정 모달 오픈, 모든 금액에 `font-variant-numeric: tabular-nums` 적용.
   - **iPhone · iPad Safari PWA**: `index.html`에 `<meta name="apple-mobile-web-app-capable" content="yes">`, `<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">`, `viewport-fit=cover` 설정. 모바일에서 입력창 포커스 시 자동 화면 확대가 일어나지 않도록 모든 `<input>`, `<select>`의 모바일 글자 크기를 `16px`(`text-base`) 이상으로 유지하고, 하단 탭바에 `env(safe-area-inset-bottom)` 패딩을 적용합니다.

### 6.3 `macos/` (Swift + SwiftUI 네이티브 앱)

1. **`macos/Package.swift`**
   - 플랫폼: `.macOS(.v14)`
   - 타겟 구성:
     - `JiminFinanceCore` (라이브러리: 모델, 검증, Keychain, API 클라이언트, ViewModel)
     - `JiminFinanceMac` (실행 타겟: SwiftUI View 계층 및 `@main` 엔트리, `JiminFinanceCore` 의존)
     - `JiminFinanceCoreTests` (테스트 타겟: `swift test`로 실행 가능)
2. **핵심 타입 및 함수 설계 (`JiminFinanceCore`)**
   - `Models.swift`: 서버 `/api/v1` JSON과 1:1 매핑되는 `Codable`, `Sendable`, `Identifiable` 구조체 (`Transaction`, `TransactionInput`, `CategoryGroup`, `CategoryTree`, `LedgerStore`, `MonthlySummary`, `CalendarMonth`, `AuthStatusResponse`, `APIErrorResponse`)
   - `KeychainStore.swift`: `Security` 프레임워크(`SecItemAdd`, `SecItemCopyMatching`, `SecItemUpdate`, `SecItemDelete`)를 사용해 `serverBaseURL`(`UserDefaults` 병행 가능)과 `authToken`(Keychain 저장)을 안전하게 관리
   - `APIClient.swift`: `actor` 또는 `final class APIClient: Sendable`
     - `request<T: Decodable>(path: String, method: String, body: Encodable?) async throws -> T`
     - 저장된 토큰이 있으면 `Authorization: Bearer <token>` 헤더 자동 첨부, `401` 수신 시 인증 해제 콜백 호출, 서버 한국어 에러 메시지(`APIErrorResponse.error`)를 `LocalizedError`로 변환
     - 서버의 모든 엔드포인트(`checkHealth`, `fetchAuthStatus`, `setupPassword`, `login`, `changePassword`, `fetchLedger`, `createTransaction`, `updateTransaction`, `deleteTransaction`, `mutateCategory...`, `mutatePaymentMethod...`, `exportBackupData`, `importBackupData`) 메서드 제공
   - `LedgerViewModel.swift`: `@MainActor @Observable final class LedgerViewModel`
     - 상태: `serverURL`, `connectionState`, `store`, `selectedYear`, `selectedMonth`, `selectedSection` (`dashboard`, `calendar`, `summary`, `management`, `settings`), `searchText`, `filterMode`, `editingTransaction`, `errorMessage`, `toastMessage`
     - 계산 프로퍼티/메서드: 현재 연/월 거래 목록, 요약 수치, 선택 날짜 상세 내역, 새로고침(`refresh()`), CRUD 액션
3. **macOS 앱 런타임 & 패키징 필수 주의사항 (`JiminFinanceMac`)**
   - SwiftPM 빌드 실행 파일이 일반 macOS GUI 앱처럼 포커스와 상단 메뉴바를 정상 획득하도록 앱 초기화 시 `NSApplication.shared.setActivationPolicy(.regular)` 및 `NSApplication.shared.activate(ignoringOtherApps: true)`를 설정합니다.
   - 키보드 단축키 지원: `⌘N`(새 거래 기록), `⌘R`(새로고침), `⌘1`~`⌘5`(사이드바 탭 전환).
   - 테이블(`Table` 또는 커스텀 행)에서 **더블클릭 수정**과 우클릭 컨텍스트 메뉴(수정/삭제)를 모두 지원합니다.
   - `macos/scripts/build-app.sh`: `swift build -c release` 실행 후 `macos/dist/JiminFinance.app/Contents/{MacOS,Resources,Info.plist}` 구조를 조립하여 Finder에서 더블클릭으로 실행 가능한 `.app` 번들을 생성합니다 (`Info.plist`에 로컬/Lightsail HTTP IP 연결도 허용하도록 `NSAppTransportSecurity -> NSAllowsArbitraryLoads: true` 설정).

---

## 7. 권장 구현 순서 및 필수 검증 체크리스트

하위 모델이 전체 구현(또는 단계별 구현)을 진행할 때는 반드시 아래 순서를 따르십시오.

### 단계별 구현 순서
1. **Step 1 — 기존 파일 이관 및 모노레포 뼈대 구성**: 기존 `src/`·`public/`의 재사용 자산을 `web/`으로 옮기고 레거시 Next.js 루트 설정 파일 제거, `.gitignore` 갱신 (`server/.venv`, `*.db`, `*.db-wal`, `*.db-shm`, `web/node_modules`, `web/dist`, `macos/.build`, `macos/dist`, `data/` 제외).
2. **Step 2 — `server/` 구현 및 `pytest` 검증**: SQLite 스키마·PRAGMA·시드 → 도메인 검증/집계 → 인증(쿠키+Bearer) → Repository → FastAPI 라우터 → 단위/통합 테스트 작성 및 통과 확인.
3. **Step 3 — `web/` 구현 및 빌드 + 정적 서빙 연동 검증**: Vite + React + Tailwind v4 구성 → `/api/v1` 연동 → `npm run typecheck && npm run build` 통과 → FastAPI가 `web/dist`를 정상 서빙하는지 확인.
4. **Step 4 — `macos/` 구현 및 `swift test` / `swift build` 검증**: `Package.swift` → `JiminFinanceCore` + 단위 테스트 → SwiftUI macOS 화면 → `swift test` 및 `scripts/build-app.sh` 번들 생성 검증.
5. **Step 5 — 배포 구성 업데이트 및 E2E 확인**: 루트 `Dockerfile`(Node에서 `web/dist` 빌드 후 Python 슬림 이미지로 복사해 FastAPI 구동), `docker-compose.yml`, `DEPLOY.md` 갱신.

### 필수 자동화 검증 명령어 (모두 통과해야 완료)
- **서버 테스트**:
  ```bash
  cd server && .venv/bin/pytest -v
  ```
- **웹 타입체크 및 프로덕션 빌드**:
  ```bash
  cd web && npm run typecheck && npm run build
  ```
- **macOS 네이티브 코어 테스트 및 앱 빌드**:
  ```bash
  cd macos && swift test && ./scripts/build-app.sh
  ```

---

## 8. 에이전트 공통 작업 규칙

1. **한국어 우선**: 모든 UI 라벨, 버튼, 안내 문구, 유효성 검증 메시지, 서버 API 오류 메시지는 명확하고 자연스러운 **한국어**로 작성합니다.
2. **단일 진실 원천 및 무결성**: 모든 영속 데이터는 서버의 SQLite DB에 저장되며, 여러 테이블/레코드를 수정하는 작업(범주·결제수단 이관 삭제 등)은 반드시 단일 SQLite 트랜잭션 안에서 원자적으로 처리합니다.
3. **코드 품질 및 경계 조건**:
   - 중복 로직을 피하고 재사용 가능한 헬퍼/모듈로 분리합니다.
   - 윤년(`2월 29일`), 월별 말일(`30일`/`31일`), `0원`/음수/쉼표 포함 금액, 빈 메모(`"내용 없음"`), 마지막 남은 범주/결제수단 삭제 차단 등 경계 조건을 빠짐없이 처리하고 테스트로 증명합니다.
4. **테스트 데이터 격리**: 테스트 실행 시 절대로 실제 운영 경로(`./data/finance.db`)를 건드리지 말고 항상 임시 디렉토리(`tmp_path`)를 사용하십시오.
5. **불확실성 처리**: 본 문서에 정의되지 않은 새로운 요구사항이나 설계 분기점이 생기면 임의로 결정하지 말고 사용자에게 먼저 확인한 뒤 진행합니다.
