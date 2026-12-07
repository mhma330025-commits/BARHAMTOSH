FROM oven/bun:1.2.22

WORKDIR /app

ENV NODE_ENV=production

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production=false

COPY . .

RUN bun run build

EXPOSE 3000

CMD ["bun", "run", "start"]
