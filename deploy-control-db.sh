#!/bin/bash
set -e

PROJECT_DIR="/home/ranxin/project/ranxin"
POSTGRES_USER="ranxin"
CONTROL_DB_USER="ranxin_control_user"
CONTROL_DB_PASSWORD="$(openssl rand -base64 24)"

MIGRATION_FILE="${PROJECT_DIR}/ranxin-data/migrations/control/V__1.0.0__init_schema.sql"

echo "[setup] applying migration to create db_ranxin_control..."
cat "${MIGRATION_FILE}" | docker exec -i ranxin-postgres-data psql -U "${POSTGRES_USER}"

echo "[setup] creating app role and granting privileges..."
cat <<'SQL_TEMPLATE' | sed "s|__CONTROL_DB_PASSWORD__|${CONTROL_DB_PASSWORD}|g" | docker exec -i ranxin-postgres-data psql -U "${POSTGRES_USER}" --dbname db_ranxin_control
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ranxin_control_user') THEN
        CREATE ROLE "ranxin_control_user" LOGIN PASSWORD '__CONTROL_DB_PASSWORD__';
      ELSE
        ALTER ROLE "ranxin_control_user" LOGIN PASSWORD '__CONTROL_DB_PASSWORD__';
      END IF;
    END
    $$;
    GRANT CONNECT ON DATABASE db_ranxin_control TO "ranxin_control_user";
    GRANT USAGE ON SCHEMA public TO "ranxin_control_user";
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "ranxin_control_user";
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO "ranxin_control_user";
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "ranxin_control_user";
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT USAGE, SELECT ON SEQUENCES TO "ranxin_control_user";
SQL_TEMPLATE

echo "[setup] writing ranxin-control/server/.env..."
cat > "${PROJECT_DIR}/ranxin-control/server/.env" <<ENV_EOF
CONTROL_DB_USER=${CONTROL_DB_USER}
CONTROL_DB_PASSWORD=${CONTROL_DB_PASSWORD}
DATABASE_URL=postgres://${CONTROL_DB_USER}:${CONTROL_DB_PASSWORD}@postgres-data:5432/db_ranxin_control
NGINX_CONTAINER_NAME=ranxin-nginx-gateway
GATEWAY_CONFIG_DIR=/data/nginx-generated
RUST_LOG=info
ENV_EOF

echo "[setup] done. CONTROL_DB_USER=${CONTROL_DB_USER}"
