# syntax=docker/dockerfile:1
# Monolito: construye el frontend con Node y luego corre el backend con FastAPI,
# sirviendo los archivos estaticos de React desde el mismo puerto.

# Etapa 1: Build del frontend React
FROM node:22-alpine AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
# npm ci = instalacion determinista desde el lockfile (nunca deriva versiones).
# El limite de memoria evita OOM del bundler en builders con poca RAM.
ENV NODE_OPTIONS=--max-old-space-size=2048
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# Etapa 2: Imagen final con Python + FastAPI
FROM python:3.13-slim
WORKDIR /app

# Instala dependencias del backend
COPY backend/requirements.txt /app/backend/requirements.txt
RUN pip install --no-cache-dir -r /app/backend/requirements.txt

# Copia el backend y el build del frontend
COPY backend/ /app/backend/
COPY --from=frontend-builder /app/frontend/dist /app/backend/dist

WORKDIR /app/backend

ENV PYTHONUNBUFFERED=1

EXPOSE 8000

CMD ["sh", "-c", "alembic upgrade head && python -m app.seed && (python -m app.seed_demo || true) && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
