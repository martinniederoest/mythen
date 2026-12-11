FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    MYTHEN_DB=/data/mythen.db

WORKDIR /srv
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
    && useradd --system --uid 10001 --home /srv mythen \
    && mkdir /data && chown mythen /data
COPY app ./app
COPY web ./web

# Commit, aus dem das Image gebaut wurde (CI: build-arg) – für den Freigabe-Knopf der Testumgebung
ARG MYTHEN_COMMIT=""
ENV MYTHEN_COMMIT=$MYTHEN_COMMIT

USER mythen
VOLUME /data
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/healthz', timeout=4)"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-server-header", "--proxy-headers", "--forwarded-allow-ips", "*"]
