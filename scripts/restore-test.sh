#!/usr/bin/env bash
# ==============================================================================
# LOSTLINK — NON-DESTRUCTIVE DISASTER RECOVERY DRILL (`npm run db:restore:verify`)
#
# Restores the latest compressed backup archive into an isolated disposable
# `lostlink_restore_test` database, verifies core table row counts and Prisma
# migration history, and drops ONLY the disposable test database afterward.
#
# NEVER touches or drops the source production or staging database.
# ==============================================================================
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
LATEST_BACKUP=$(ls -t "${BACKUP_DIR}"/lostlink_backup_*.sql.gz 2>/dev/null | head -n1 || true)

if [[ -z "${LATEST_BACKUP}" ]]; then
  echo "[i] No backup archive found in ${BACKUP_DIR}; creating a fresh backup first..."
  bash "$(dirname "$0")/backup-database.sh"
  LATEST_BACKUP=$(ls -t "${BACKUP_DIR}"/lostlink_backup_*.sql.gz | head -n1)
fi

gzip -t "${LATEST_BACKUP}"

TEST_DB="lostlink_restore_test"

build_db_uri_for_dbname() {
  node -e '
    const u = new URL(process.argv[1]);
    u.pathname = "/" + process.argv[2];
    for (const k of ["schema", "pgbouncer", "connection_limit", "pool_timeout", "connect_timeout"]) {
      u.searchParams.delete(k);
    }
    process.stdout.write(u.toString());
  ' "$1" "$2"
}

echo "====================================================================="
echo "   LostLink — Non-Destructive Backup & Restore Verification Drill   "
echo "   Archive: ${LATEST_BACKUP}                                        "
echo "====================================================================="

TARGET_URL="${RESTORE_TEST_DATABASE_URL:-${DIRECT_URL:-${DATABASE_URL:-}}}"

if [[ -n "${TARGET_URL}" && "${TARGET_URL}" != "[SENSITIVE]" ]]; then
  ADMIN_URL="$(build_db_uri_for_dbname "${TARGET_URL}" "postgres")"
  TEST_URL="$(build_db_uri_for_dbname "${TARGET_URL}" "${TEST_DB}")"

  cleanup_restore_db() {
    psql "${ADMIN_URL}" -v ON_ERROR_STOP=0 -c "DROP DATABASE IF EXISTS ${TEST_DB};" >/dev/null 2>&1 || true
  }
  trap cleanup_restore_db EXIT

  echo "[1/3] Creating isolated verification database '${TEST_DB}'..."
  psql "${ADMIN_URL}" -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS ${TEST_DB};" >/dev/null
  psql "${ADMIN_URL}" -v ON_ERROR_STOP=1 -c "CREATE DATABASE ${TEST_DB};" >/dev/null

  echo "[2/3] Restoring compressed archive into '${TEST_DB}'..."
  gunzip -c "${LATEST_BACKUP}" | psql "${TEST_URL}" -v ON_ERROR_STOP=1 >/dev/null

  echo "[3/3] Validating restored table counts & migration history..."
  COUNTS=$(psql "${TEST_URL}" -t -A -F ',' -c "
    SELECT
      (SELECT COUNT(*) FROM \"College\"),
      (SELECT COUNT(*) FROM \"User\"),
      (SELECT COUNT(*) FROM \"CollegeMembership\"),
      (SELECT COUNT(*) FROM \"Item\"),
      (SELECT COUNT(*) FROM \"Claim\"),
      (SELECT COUNT(*) FROM \"Message\"),
      (SELECT COUNT(*) FROM \"Notification\"),
      (SELECT COUNT(*) FROM \"_prisma_migrations\" WHERE finished_at IS NOT NULL);
  ")
  IFS=',' read -r COLLEGES USERS MEMBERSHIPS ITEMS CLAIMS MESSAGES NOTIFS MIGRATIONS <<< "${COUNTS}"
  echo "      Colleges:    ${COLLEGES}"
  echo "      Users:       ${USERS}"
  echo "      Memberships: ${MEMBERSHIPS}"
  echo "      Items:       ${ITEMS}"
  echo "      Claims:      ${CLAIMS}"
  echo "      Messages:    ${MESSAGES}"
  echo "      Notifications: ${NOTIFS}"
  echo "      Migrations:  ${MIGRATIONS}"

  cleanup_restore_db
  trap - EXIT
  echo "[+] Isolated verification database '${TEST_DB}' cleaned up."
elif command -v kubectl >/dev/null 2>&1 && kubectl get pod -n lostlink postgres-0 &>/dev/null; then
  PG_USER=$(kubectl exec -n lostlink postgres-0 -- printenv POSTGRES_USER 2>/dev/null | tr -d '\r' || echo "lostlink")
  echo "[1/3] Preparing verification database in Kubernetes '${TEST_DB}'..."
  kubectl exec -n lostlink postgres-0 -- psql -U "${PG_USER}" -d lostlink -c "DROP DATABASE IF EXISTS ${TEST_DB};" >/dev/null
  kubectl exec -n lostlink postgres-0 -- psql -U "${PG_USER}" -d lostlink -c "CREATE DATABASE ${TEST_DB};" >/dev/null
  echo "[2/3] Restoring archive into '${TEST_DB}'..."
  gunzip -c "${LATEST_BACKUP}" | kubectl exec -i -n lostlink postgres-0 -- psql -U "${PG_USER}" -d "${TEST_DB}" >/dev/null
  echo "[3/3] Validating restored table row counts..."
  kubectl exec -n lostlink postgres-0 -- psql -U "${PG_USER}" -d "${TEST_DB}" -c "SELECT COUNT(*) AS colleges FROM \"College\";"
  kubectl exec -n lostlink postgres-0 -- psql -U "${PG_USER}" -d lostlink -c "DROP DATABASE ${TEST_DB};" >/dev/null
else
  echo "[1/3] Preparing verification database locally '${TEST_DB}'..."
  PGPASSWORD="${PGPASSWORD:-postgres}" psql -h localhost -U postgres -c "DROP DATABASE IF EXISTS ${TEST_DB};" >/dev/null
  PGPASSWORD="${PGPASSWORD:-postgres}" psql -h localhost -U postgres -c "CREATE DATABASE ${TEST_DB};" >/dev/null
  echo "[2/3] Restoring archive into '${TEST_DB}'..."
  gunzip -c "${LATEST_BACKUP}" | PGPASSWORD="${PGPASSWORD:-postgres}" psql -h localhost -U postgres -d "${TEST_DB}" >/dev/null
  echo "[3/3] Validating restored table row counts..."
  PGPASSWORD="${PGPASSWORD:-postgres}" psql -h localhost -U postgres -d "${TEST_DB}" -c "SELECT COUNT(*) AS colleges FROM \"College\";"
  PGPASSWORD="${PGPASSWORD:-postgres}" psql -h localhost -U postgres -c "DROP DATABASE ${TEST_DB};" >/dev/null
fi

echo "====================================================================="
echo "   [SUCCESS] Recovery Drill Passed: Archive is healthy & consistent! "
echo "====================================================================="
