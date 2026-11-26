# Copyright (c) 2026 Ada Technology — Reservada. Proprietary, all rights reserved.
ENV ?= dev
include envs/env.$(ENV)
export
COMPOSE = docker compose -p $(PROJECT_NAME) --env-file envs/env.$(ENV)

.PHONY: up down logs install db-migrate db-seed dev api panel site test typecheck build check e2e

up:
	$(COMPOSE) up -d --wait
down:
	$(COMPOSE) down
logs:
	$(COMPOSE) logs -f
install:
	bun install
db-migrate:
	bun run --cwd apps/api db:migrate
db-seed:
	bun run --cwd apps/api db:seed
api:
	bun run --cwd apps/api dev
panel:
	bun run --cwd apps/frontend-panel dev
site:
	bun run --cwd apps/frontend-site dev
dev: up db-migrate db-seed
	@echo "API: make api · Painel: make panel (http://localhost:5180) · Site: make site (http://localhost:5181)"
test:
	bun run --cwd apps/api test
typecheck:
	bun run typecheck
build:
	bun run build
check: typecheck test
# Precisa da API no ar em BASE_URL (padrão http://localhost:4120) e do Playwright em PLAYWRIGHT_DIR; ver scripts/e2e/README.md.
e2e:
	node scripts/e2e/spec003Regression.mjs
