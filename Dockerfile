FROM node:24-bookworm-slim AS frontend
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt && useradd --create-home appuser && install -d -o appuser -g appuser /app/.lifelens-cache
COPY backend/ backend/
COPY knowledge/ knowledge/
COPY --from=frontend /build/frontend/dist/ web/
COPY server.py .
USER appuser
EXPOSE 8080
CMD ["python", "server.py"]
