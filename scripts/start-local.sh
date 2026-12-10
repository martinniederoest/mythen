#!/bin/bash
# MythenApp ohne Docker starten (Mac mini, wie die übrigen Apps im app-launcher): http://localhost:8642
# Erster Admin: ./scripts/start-local.sh create-admin <name>
set -euo pipefail
cd "$(dirname "$0")/.."
if [ ! -x .venv/bin/python ]; then
  python3 -m venv .venv
  .venv/bin/pip install -q -r requirements.txt
fi
export MYTHEN_DB="${MYTHEN_DB:-$PWD/data/mythen.db}"
export MYTHEN_COOKIE_SECURE="${MYTHEN_COOKIE_SECURE:-false}"
if [ "${1:-}" = "create-admin" ] || [ "${1:-}" = "reset-password" ] || [ "${1:-}" = "list-users" ]; then
  exec .venv/bin/python -m app.cli "$@"
fi
exec .venv/bin/uvicorn app.main:app --no-server-header --host 127.0.0.1 --port "${MYTHEN_PORT:-8642}"
