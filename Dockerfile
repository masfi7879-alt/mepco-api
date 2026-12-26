FROM ghcr.io/puppeteer/puppeteer:23.11.1
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY . .
ENV PUPPETEER_CACHE_DIR=/home/pptruser/.cache/puppeteer
CMD ["node","server.js"]
