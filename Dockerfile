# The hosted demo: the review page in demo mode, with fictional data and no secrets.
# It is not a way to run your own job search: that runs on your computer (see the README).
FROM node:22-bookworm-slim

WORKDIR /app
ENV NODE_ENV=production DEMO_MODE=true LOG_TO_FILE=false REVIEW_NO_OPEN=1

# tsx (a dependency) runs the TypeScript directly, as `npm run review` does; dev tools are left out.
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# Only what the demo runs and seeds from: never config/, data/ or .env (see .dockerignore).
COPY src ./src
COPY examples ./examples
COPY evals/cv.json ./evals/cv.json

RUN chown -R node:node /app
USER node
EXPOSE 10000
ENV PORT=10000
CMD ["node", "--import", "tsx", "src/review/server.ts"]
