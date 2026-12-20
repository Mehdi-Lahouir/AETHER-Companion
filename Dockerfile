FROM node:22-alpine AS dependencies
WORKDIR /web
COPY apps/web/package*.json .
RUN npm ci --no-audit --no-fund
FROM dependencies AS web
COPY apps/web/*.ts apps/web/tsconfig.json .
COPY apps/web/public/index.html apps/web/public/style.css public/
RUN cp node_modules/pdfjs-dist/build/pdf.min.mjs node_modules/pdfjs-dist/build/pdf.worker.min.mjs public/ && cp node_modules/pdfjs-dist/LICENSE public/pdfjs-license.txt && cp node_modules/fflate/LICENSE public/fflate-license.txt
RUN cp node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2 public/manrope.woff2 && cp node_modules/@fontsource-variable/manrope/LICENSE public/manrope-license.txt
RUN npx tsc --strict --experimentalDecorators --noEmit --target es2022 --moduleResolution bundler --module esnext main.ts && npx esbuild main.ts --bundle --minify --tsconfig=tsconfig.json --outfile=public/app.js

FROM web AS review-test
COPY apps/web/test/review.cjs .
RUN npx esbuild review.ts --platform=node --format=cjs --outfile=review.js && node review.cjs
COPY apps/web/test/documents.cjs .
RUN npx esbuild documents.ts --platform=node --format=cjs --outfile=documents.js && node documents.cjs

FROM node:22-alpine AS browser
WORKDIR /tests
RUN apk add --no-cache chromium && npm install --no-audit --no-fund playwright-core@1.56.1
COPY --from=dependencies /web/node_modules/fflate ./node_modules/fflate
COPY apps/web/test/browser.cjs .
CMD ["node","browser.cjs"]

FROM python:3.12-slim AS base
WORKDIR /app
COPY apps/api/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

FROM base AS backup-deps
RUN pip install --no-cache-dir cryptography==46.0.5

FROM backup-deps AS backup
RUN mkdir /journal /backups && chown 65534:65534 /journal /backups
COPY apps/api/migrations migrations
COPY --chmod=0644 apps/api/history.py apps/api/project_context.py apps/api/http_policy.py apps/organizer/service.py apps/backup/archive.py ./
USER 65534:65534
ENTRYPOINT ["python", "-B", "archive.py"]

FROM base AS organizer
RUN mkdir /journal && chown 65534:65534 /journal
COPY --chmod=0644 apps/organizer/service.py apps/api/http_policy.py ./
USER 65534:65534
CMD ["python", "-B", "service.py"]

FROM base AS checks
RUN pip install ruff mypy pytest
COPY apps/api/migrations migrations
COPY --chmod=0644 apps/api/*.py .
COPY --chmod=0644 apps/organizer/*.py .
COPY --chmod=0644 apps/backup/*.py .
COPY --from=review-test /web/public public
RUN ruff check && mypy --strict main.py http_policy.py history.py memory.py library.py routing.py workspace.py project_context.py service.py && pytest -q

FROM base
COPY apps/api/migrations migrations
COPY --chmod=0644 apps/api/history.py .
COPY --chmod=0644 apps/api/http_policy.py .
COPY --chmod=0644 apps/api/project_context.py .
COPY --chmod=0644 apps/api/memory.py .
COPY --chmod=0644 apps/api/library.py .
COPY --chmod=0644 apps/api/evidence.py .
COPY --chmod=0644 apps/api/routing.py .
COPY --chmod=0644 apps/api/workspace.py .
COPY --chmod=0644 apps/api/main.py .
COPY --from=web /web/public public
USER 65534
CMD ["sh","-ec","python -c 'from history import migrate; migrate()' && exec uvicorn main:app --host 0.0.0.0 --no-access-log"]
