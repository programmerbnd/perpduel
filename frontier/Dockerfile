FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
 && mkdir /data && chown node:node /data
COPY feed.mjs paper.mjs server.mjs party.mjs clans.mjs jack.mjs midway.mjs ./
COPY public/ ./public/
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4173 DATA_FILE=/data/frontier-data.json
USER node
VOLUME ["/data"]
EXPOSE 4173
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.mjs"]
