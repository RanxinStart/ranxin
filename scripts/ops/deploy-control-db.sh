#!/bin/bash
set -e

PROJECT_DIR="/home/ranxin/project/ranxin"
POSTGRES_USER="ranxin"
CONTROL_DB_USER="ranxin_control_user"
CONTROL_ENV="${PROJECT_DIR}/apps/ranxin-control/.env"

# 如果已有 .env 则复用密码，避免每次部署都轮换凭证
if [ -f "${CONTROL_ENV}" ]; then
    CONTROL_DB_PASSWORD=$(sed -n 's/^CONTROL_DB_PASSWORD=//p' "${CONTROL_ENV}")
    echo "[setup] reusing existing CONTROL_DB_PASSWORD from ${CONTROL_ENV}"
else

    echo "[setup] CONTROL_ENV is required; configure the existing credentials first" >&2
    exit 1
fi

[ -n "${CONTROL_DB_PASSWORD}" ] || { echo "[setup] CONTROL_DB_PASSWORD is required" >&2; exit 1; }

# 复用或生成管理员凭据与 JWT 密钥
CONTROL_ADMIN_USER="ranxin"
if [ -f "${CONTROL_ENV}" ]; then
    CONTROL_ADMIN_PASSWORD=$(sed -n 's/^CONTROL_ADMIN_PASSWORD=//p' "${CONTROL_ENV}")

    CONTROL_JWT_SECRET=$(sed -n 's/^CONTROL_JWT_SECRET=//p' "${CONTROL_ENV}")
else

    echo "[setup] CONTROL_ENV is required; configure the existing credentials first" >&2
    exit 1
fi
[ -n "${CONTROL_ADMIN_PASSWORD}" ] || { echo "[setup] CONTROL_ADMIN_PASSWORD is required" >&2; exit 1; }
[ -z "${CONTROL_JWT_SECRET}" ] && CONTROL_JWT_SECRET="$(openssl rand -base64 32)"


MIGRATION_DIR="${PROJECT_DIR}/infra/ranxin-data/migrations/control"

echo "[setup] applying control migrations from ${MIGRATION_DIR}..."
for f in "${MIGRATION_DIR}"/V__*.sql; do
    [ -e "$f" ] || continue
    echo "[setup] applying $(basename "$f")..."
    cat "$f" | docker exec -i ranxin-postgres-data psql -U "${POSTGRES_USER}"
done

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

# URL 编码密码，防止 !/@ 破坏 DATABASE_URL 解析
ENCODED_DB_PASSWORD=$(printf '%s' "${CONTROL_DB_PASSWORD}" | bun --no-env-file -e 'let value=""; for await (const chunk of process.stdin) value += chunk; process.stdout.write(encodeURIComponent(value).replace(/[!\x27()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase()));')

echo "[setup] writing ${CONTROL_ENV}..."
cat > "${CONTROL_ENV}" <<ENV_EOF
CONTROL_DB_USER=${CONTROL_DB_USER}
CONTROL_DB_PASSWORD=${CONTROL_DB_PASSWORD}
DATABASE_URL=postgres://${CONTROL_DB_USER}:${ENCODED_DB_PASSWORD}@postgres-data:5432/db_ranxin_control
NGINX_CONTAINER_NAME=ranxin-nginx-gateway
GATEWAY_CONFIG_DIR=/data/nginx-generated
PROJECTS_HOST_ROOT=${PROJECT_DIR}
RUST_LOG=info
CONTROL_ADMIN_USER=${CONTROL_ADMIN_USER}
CONTROL_ADMIN_PASSWORD=${CONTROL_ADMIN_PASSWORD}
CONTROL_JWT_SECRET=${CONTROL_JWT_SECRET}
ENV_EOF

echo "[setup] done. CONTROL_DB_USER=${CONTROL_DB_USER}"
