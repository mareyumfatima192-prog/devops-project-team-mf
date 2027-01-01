FROM node:24-alpine

WORKDIR /app

COPY --chown=node:node package*.json ./

RUN chown node:node /app

USER node

RUN npm ci --ignore-scripts

COPY --chown=node:node tools/ ./tools/
COPY --chown=node:node src/ ./src/

RUN mkdir -p out && \
    for file in src/*.md; do \
      node tools/build.js "$file" "out/$(basename "$file" .md).html"; \
    done

EXPOSE 3000

CMD ["node", "tools/server.js"]
