#!/usr/bin/env bash
# ==============================================================================
# LOSTLINK — NON-DESTRUCTIVE DATABASE BACKUP UTILITY (`npm run db:backup`)
#
# Creates a compressed, timestamped pg_dump archive (`./backups/*.sql.gz`) and
# validates archive integrity via `gzip -t`.
#
# Priority:
#   1. DIRECT_URL (preferred for Supabase/Neon — bypasses PgBouncer :6543)
#   2. DATABASE_URL
#   3. Kubernetes postgres-0 pod (optional legacy cluster)
#   4. Running local Docker postgres container
#   5. Local localhost:5432 PostgreSQL fallback
#
# Security: NEVER prints connection passwords or raw URLs.
# ==============================================================================
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
mkdir -p "${BACKUP_DIR}"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="${BACKUP_DIR}/lostlink_backup_${TIMESTAMP}.sql.gz"

# Strip Prisma-only URI query params (schema, pgbouncer, connection_limit, etc.)
# that pg_dump rejects, without ever printing credentials.
sanitize_pg_uri() {
  node -e '
    const raw = process.argv[1];
    const u = new URL(raw);
    for (const k of ["schema", "pgbouncer", "connection_limit", "pool_timeout", "connect_timeout"]) {
      u.searchParams.delete(k);
    }
    process.stdout.write(u.toString());
  ' "$1"
}

describe_pg_target() {
  node -e '
    const u = new URL(process.argv[1]);
    process.stdout.write(`${u.hostname}:${u.port || "5432"}${u.pathname}`);
  ' "$1"
}

echo "====================================================================="
echo "   LostLink — Database Backup Utility (Read-Only pg_dump)           "
echo "   Target File: ${BACKUP_FILE}                                      "
echo "====================================================================="

SOURCE_URL="${DIRECT_URL:-${DATABASE_URL:-}}"

if [[ -n "${SOURCE_URL}" && "${SOURCE_URL}" != "[SENSITIVE]" ]]; then
  CLEAN_URL="$(sanitize_pg_uri "${SOURCE_URL}")"
  TARGET_LABEL="$(describe_pg_target "${SOURCE_URL}")"
  echo "[+] Dumping PostgreSQL target via configured URL (${TARGET_LABEL})..."
  pg_dump --no-owner --no-privileges "${CLEAN_URL}" | gzip -9 > "${BACKUP_FILE}"
elif command -v kubectl >/dev/null 2>&1 && kubectl get pod -n lostlink postgres-0 &>/dev/null; then
  echo "[+] Detected running Kubernetes PostgreSQL pod (postgres-0 in 'lostlink')..."
  PG_USER=$(kubectl exec -n lostlink postgres-0 -- printenv POSTGRES_USER 2>/dev/null | tr -d '\r' || echo "lostlink")
  kubectl exec -n lostlink postgres-0 -- pg_dump --no-owner --no-privileges -U "${PG_USER}" lostlink | gzip -9 > "${BACKUP_FILE}"
elif command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -q "postgres"; then
  PG_CONTAINER=$(docker ps --format '{{.Names}}' | grep "postgres" | head -n1)
  echo "[+] Detected running Docker PostgreSQL container (${PG_CONTAINER})..."
  docker exec -t "${PG_CONTAINER}" pg_dump --no-owner --no-privileges -U lostlink lostlink | gzip -9 > "${BACKUP_FILE}"
else
  echo "[+] Dumping local PostgreSQL connection (localhost:5432/lostlink)..."
  PGPASSWORD="${PGPASSWORD:-postgres}" pg_dump --no-owner --no-privileges -h localhost -p 5432 -U postgres -d lostlink | gzip -9 > "${BACKUP_FILE}"
fi

gzip -t "${BACKUP_FILE}"
if [[ ! -s "${BACKUP_FILE}" ]]; then
  echo "[-] ERROR: Backup file is empty!"
  rm -f "${BACKUP_FILE}"
  exit 1
fi

BACKUP_SIZE=$(ls -lh "${BACKUP_FILE}" | awk '{print $5}')
echo "[+] Backup created and gzip integrity verified!"
echo "    File: ${BACKUP_FILE}"
echo "    Size: ${BACKUP_SIZE}"
echo "====================================================================="
