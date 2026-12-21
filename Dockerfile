# Stage 1: Build static React + Vite PWA
FROM node:22-alpine AS web-builder
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# Stage 2: Python FastAPI + SQLite runtime serving API + static web/dist
FROM python:3.12-slim AS runner
WORKDIR /app/server

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8000 \
    FINANCE_DB_PATH=/app/data/finance.db \
    FINANCE_BACKUP_DIR=/app/data/backups \
    FINANCE_WEB_DIST=/app/web/dist

RUN useradd --create-home --shell /bin/bash appuser && \
    mkdir -p /app/data /app/web/dist && \
    chown -R appuser:appuser /app

COPY server/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY --chown=appuser:appuser server/app ./app
COPY --from=web-builder --chown=appuser:appuser /web/dist /app/web/dist

USER appuser
EXPOSE 8000
VOLUME ["/app/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health')" || exit 1

CMD ["uvicorn", "app.asgi:app", "--host", "0.0.0.0", "--port", "8000"]
