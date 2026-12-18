FROM node:22-bookworm-slim AS node
FROM python:3.12-slim-bookworm
COPY --from=node /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 ca-certificates && rm -rf /var/lib/apt/lists/*
COPY neyasno-deploy.zip /tmp/neyasno-deploy.zip
RUN python -m zipfile -e /tmp/neyasno-deploy.zip /app && rm /tmp/neyasno-deploy.zip && pip install --no-cache-dir -r requirements.txt
RUN useradd --create-home --uid 10001 neyasno && mkdir -p /app/data-v2 && chown -R neyasno:neyasno /app/data-v2
USER neyasno
ENV PYTHONUNBUFFERED=1 NEYASNO_HOSTED=1
EXPOSE 10000
CMD ["python", "run.py"]
