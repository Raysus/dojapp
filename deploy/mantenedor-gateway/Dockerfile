FROM node:24-alpine
WORKDIR /app
COPY server.mjs audit.mjs demo-users.mjs operations.mjs ./
RUN mkdir -p /data && chown node:node /data
ENV AUDIT_DB=/data/audit/admin-audit.sqlite
ENV OPERATIONS_DB=/data/audit/operations.sqlite
USER node
EXPOSE 3010
CMD ["node", "server.mjs"]
