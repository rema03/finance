from __future__ import annotations

import sqlite3
from datetime import datetime, timezone

DEFAULT_CATEGORIES: dict[str, list[tuple[str, list[str]]]] = {
    "income": [
        ("근로소득", ["급여", "상여/인센티브", "부업/프리랜서"]),
        ("금융/기타수입", ["이자/배당", "용돈/선물", "중고판매/환급", "기타수입"]),
    ],
    "expense": [
        ("식비", ["식료품", "외식", "카페/간식", "배달"]),
        ("주거/통신", ["월세/관리비", "공과금", "통신/인터넷", "구독서비스"]),
        ("교통/차량", ["대중교통", "택시", "주유/유지비"]),
        ("생활/쇼핑", ["생필품", "의류/미용", "가전/가구"]),
        ("건강/의료", ["병원/약국", "운동/건강식품"]),
        ("문화/여가", ["여행/숙박", "영화/도서/취미", "모임/경조사"]),
        ("교육/자기계발", ["강의/도서", "자격증/학습"]),
        ("저축/투자", ["적금/예금", "투자", "비상금"]),
        ("기타지출", ["기타"]),
    ],
}

DEFAULT_PAYMENT_METHODS: list[str] = [
    "신용카드",
    "체크카드",
    "현금",
    "계좌이체",
    "간편결제",
]


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def seed_defaults_if_empty(conn: sqlite3.Connection) -> None:
    now = utc_now_iso()

    cat_count = conn.execute("SELECT COUNT(*) FROM categories").fetchone()[0]
    if cat_count == 0:
        rows: list[tuple[str, str, str, int, int, str]] = []
        for tx_type, groups in DEFAULT_CATEGORIES.items():
            for major_order, (major, minors) in enumerate(groups):
                for minor_order, minor in enumerate(minors):
                    rows.append((tx_type, major, minor, major_order, minor_order, now))
        conn.executemany(
            """
            INSERT INTO categories (type, major, minor, major_order, minor_order, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            rows,
        )

    pm_count = conn.execute("SELECT COUNT(*) FROM payment_methods").fetchone()[0]
    if pm_count == 0:
        conn.executemany(
            """
            INSERT INTO payment_methods (name, sort_order, created_at)
            VALUES (?, ?, ?)
            """,
            [(name, idx, now) for idx, name in enumerate(DEFAULT_PAYMENT_METHODS)],
        )
