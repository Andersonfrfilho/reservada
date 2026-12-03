# Copyright (c) 2026 Ada Technology — Reservada. Proprietary, all rights reserved.
ENV ?= dev
# Value from the command line or the shell, before the env file is included (used by tenant-import's guard).
INCOMING_DATABASE_URL := $(DATABASE_URL)
include envs/env.$(ENV)
export
COMPOSE = docker compose -p $(PROJECT_NAME) --env-file envs/env.$(ENV)

.PHONY: up down logs install db-migrate db-seed tenant-import media-to-bucket mail-templates demo-seed demo-clear agenda-demo dev api panel site test typecheck build guard guard-test check e2e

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
# Applies a company pack (apps/api/src/modules/tenantPack): make tenant-import PACK=<dir> [DRY_RUN=1] [CONFIRM=1] [DATABASE_URL=<url>].
# Without CONFIRM=1 (or DRY_RUN=1) it only shows the masked destination. DATABASE_URL must be a make argument: it beats the env file;
# a DATABASE_URL exported in the shell does not (the include overrides it), so that case is refused. Never applies migrations.
tenant-import:
	@test -n "$(PACK)" || (echo "Informe PACK=<diretorio do pacote>"; exit 2)
	@if [ -n "$(INCOMING_DATABASE_URL)" ] && [ "$(origin DATABASE_URL)" != "command line" ] && [ "$(INCOMING_DATABASE_URL)" != "$(DATABASE_URL)" ]; then echo "DATABASE_URL do shell seria ignorado (envs/env.$(ENV) vence). Use: make tenant-import PACK=... DATABASE_URL=<url>"; exit 2; fi
	bun run --cwd apps/api db:import-pack $(abspath $(PACK)) $(if $(DRY_RUN),--dry-run,) $(if $(CONFIRM),--yes,)
# Copies the legacy bytea files (photos, brand, audio, WhatsApp media) to the private bucket and verifies sha256: make media-to-bucket [CONFIRM=1] [CLEAR_BYTES=1].
# Without CONFIRM=1 it only shows the masked database and destination. CLEAR_BYTES=1 (a later run) nulls the bytea of rows whose bucket copy is verified again.
media-to-bucket:
	cd apps/api && bun --env-file=../../envs/env.$(ENV) src/infra/storage/migrateMediaToBucket.ts $(if $(CLEAR_BYTES),--clear-bytes,) $(if $(CONFIRM),--yes,)
# Saves the versioned e-mail models (apps/api/src/modules/mail/templates) in the notification module, per company: make mail-templates [UPDATE=1 CONFIRM=1].
mail-templates:
	bun run --cwd apps/api mail:templates $(if $(UPDATE),--update,) $(if $(CONFIRM),--yes,)
# Fictional activity (customers, reservations, orders, conversations, notices) in an existing company: make demo-seed TENANT=<slug> [FUTURE_BLOCKING=1] [DATABASE_URL=<url>].
# demo-clear removes exactly what it made (found by the area-code-00 phones). In a container: bun src/infra/database/demoData/demoSeed.ts --tenant <slug>.
demo-seed:
	@test -n "$(TENANT)" || (echo "Informe TENANT=<slug da empresa>"; exit 2)
	bun run --cwd apps/api demo:seed --tenant $(TENANT) $(if $(FUTURE_BLOCKING),--future-blocking,)
# Holds, portal booking and a block around today for the panel Agenda: make agenda-demo TENANT=<slug> [CLEAR=1] [DATABASE_URL=<url>].
agenda-demo:
	@test -n "$(TENANT)" || (echo "Informe TENANT=<slug da empresa>"; exit 2)
	bun run --cwd apps/api agenda:demo --tenant $(TENANT) $(if $(CLEAR),--clear,)
demo-clear:
	@test -n "$(TENANT)" || (echo "Informe TENANT=<slug da empresa>"; exit 2)
	bun run --cwd apps/api demo:clear --tenant $(TENANT)
dev: up db-migrate db-seed
	@echo "API: make api · Painel: make panel (http://localhost:5180) · Site: make site (http://localhost:5181)"
test:
	bun run --cwd apps/api test
typecheck:
	bun run typecheck
build:
	bun run build
# Varre os arquivos rastreados contra FORBIDDEN_TERMS_FILE (padrão ~/.config/reservada/forbidden-terms.txt) ou FORBIDDEN_TERMS; CI=true sem lista falha.
guard:
	bun scripts/guard/forbiddenTerms.ts
guard-test:
	bun test scripts/guard
check: typecheck test guard-test guard
# Precisa da API no ar em BASE_URL (padrão http://localhost:4120) e do Playwright em PLAYWRIGHT_DIR; ver scripts/e2e/README.md.
e2e:
	node scripts/e2e/spec003Regression.mjs
