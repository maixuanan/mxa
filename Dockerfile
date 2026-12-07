FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY serve-private.cjs sheets.cjs training.cjs ./
COPY assistant/training.py assistant/online_learning.py ./assistant/
COPY dist/*.html dist/*.css dist/app.js dist/training.js ./dist/
ENV LOCALAPPDATA=/data GAMENET_PYTHON=/usr/bin/python3 GAMENET_BIND=0.0.0.0 PORT=8080
RUN mkdir -p /data/GameNetWeb && chown -R node:node /data
USER node
VOLUME ["/data"]
EXPOSE 8080
CMD ["node","serve-private.cjs"]
