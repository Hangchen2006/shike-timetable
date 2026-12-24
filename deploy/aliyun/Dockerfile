FROM node:24-alpine
WORKDIR /app
COPY dist/ ./dist/
COPY server/*.mjs ./server/
RUN mkdir -p /data && chown node:node /data
ENV SHIKE_MODE=cloud SHIKE_HOST=0.0.0.0 SHIKE_DATA_DIR=/data PORT=4173 SHIKE_ALLOW_REGISTER=0
VOLUME ["/data"]
USER node
EXPOSE 4173
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:4173/api/health').then(r=>r.json()).then(b=>process.exit(b.service==='shike-sync'&&b.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/server.mjs"]
