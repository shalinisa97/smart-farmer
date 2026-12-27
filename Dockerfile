# Smart Farmer — single-container image (works on Render, Railway, Fly.io, Koyeb, Cloud Run, etc.)
# The React app is already built into frontend/dist, so no Node step is needed here.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONIOENCODING=utf-8 \
    PORT=8000

WORKDIR /app

COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

COPY . .

EXPOSE 8000

# On first boot the backend creates the SQLite database and seeds the demo catalogue, market data and demo farmer.
CMD ["sh", "-c", "uvicorn backend.main:app --host 0.0.0.0 --port ${PORT}"]
