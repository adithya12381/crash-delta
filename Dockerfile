FROM node:22-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg python3 python3-pip python-is-python3 git ca-certificates \
    && pip3 install --no-cache-dir --break-system-packages yt-dlp edge-tts \
    && apt-get clean && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY . .

RUN mkdir -p /app/sessions /app/tmp && chmod -R 777 /app
ENV PORT=7860
ENV HOME=/tmp

EXPOSE 7860
CMD ["npm", "start"]
