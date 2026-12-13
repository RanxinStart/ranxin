#!/bin/bash
# ============================================================
# PG 实例初始化：创建逻辑隔离的业务库 + 业务账号 + 最小特权授权
# ============================================================
# 由 pgvector 镜像 entrypoint 自动执行（仅首次创建数据卷时）
# 修改后需清空 pgdata-data 卷才会重新执行
# 规范：落实 AGENTS.md [DATA] 红线 D2 最小特权原则
# ============================================================
set -e

# ------------------------------------------------------------
# 1. 创建逻辑隔离的业务库
# ------------------------------------------------------------
for db in db_ranxin_common db_ranxin_view db_ranxin_tools db_ranxin_memory db_ranxin_control db_ranxin_skill; do
  echo "[init] creating business database: $db"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" <<-EOSQL
    CREATE DATABASE $db;
EOSQL
done

# 管理面板元数据库（自研 DB-Admin）
for db in db_admin; do
  echo "[init] creating management database: $db"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" <<-EOSQL
    CREATE DATABASE $db;
EOSQL
done

# ------------------------------------------------------------
# 2. 在 memory 库启用 pgvector 扩展（需 superuser）
# ------------------------------------------------------------
echo "[init] enabling pgvector in db_ranxin_memory"
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname db_ranxin_memory <<-EOSQL
    CREATE EXTENSION IF NOT EXISTS vector;
EOSQL

# ------------------------------------------------------------
# 3. 创建业务账号并授予最小特权（仅 DML，禁止 DDL）
# ------------------------------------------------------------
# 凭证由 .env 注入：TOOLS_DB_USER/PASSWORD、MEMORY_DB_USER/PASSWORD、CONTROL_DB_USER/PASSWORD
# 授权范围：仅所属库的 SELECT/INSERT/UPDATE/DELETE
# ------------------------------------------------------------

if [ -n "$TOOLS_DB_USER" ] && [ -n "$TOOLS_DB_PASSWORD" ]; then
  echo "[init] creating app role: $TOOLS_DB_USER (db_ranxin_tools)"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname db_ranxin_tools <<-EOSQL
    DO \$\$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '$TOOLS_DB_USER') THEN
        CREATE ROLE "$TOOLS_DB_USER" LOGIN PASSWORD '$TOOLS_DB_PASSWORD';
      ELSE
        ALTER ROLE "$TOOLS_DB_USER" LOGIN PASSWORD '$TOOLS_DB_PASSWORD';
      END IF;
    END
    \$\$;
    GRANT CONNECT ON DATABASE db_ranxin_tools TO "$TOOLS_DB_USER";
    GRANT USAGE ON SCHEMA public TO "$TOOLS_DB_USER";
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "$TOOLS_DB_USER";
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO "$TOOLS_DB_USER";
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "$TOOLS_DB_USER";
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT USAGE, SELECT ON SEQUENCES TO "$TOOLS_DB_USER";
EOSQL
else
  echo "[init] WARN: TOOLS_DB_USER/PASSWORD not set, skipping app role creation"
fi

if [ -n "$MEMORY_DB_USER" ] && [ -n "$MEMORY_DB_PASSWORD" ]; then
  echo "[init] creating app role: $MEMORY_DB_USER (db_ranxin_memory)"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname db_ranxin_memory <<-EOSQL
    DO \$\$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '$MEMORY_DB_USER') THEN
        CREATE ROLE "$MEMORY_DB_USER" LOGIN PASSWORD '$MEMORY_DB_PASSWORD';
      ELSE
        ALTER ROLE "$MEMORY_DB_USER" LOGIN PASSWORD '$MEMORY_DB_PASSWORD';
      END IF;
    END
    \$\$;
    GRANT CONNECT ON DATABASE db_ranxin_memory TO "$MEMORY_DB_USER";
    GRANT USAGE ON SCHEMA public TO "$MEMORY_DB_USER";
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "$MEMORY_DB_USER";
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO "$MEMORY_DB_USER";
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "$MEMORY_DB_USER";
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT USAGE, SELECT ON SEQUENCES TO "$MEMORY_DB_USER";
EOSQL
else
  echo "[init] WARN: MEMORY_DB_USER/PASSWORD not set, skipping app role creation"
fi

if [ -n "$CONTROL_DB_USER" ] && [ -n "$CONTROL_DB_PASSWORD" ]; then
  echo "[init] creating app role: $CONTROL_DB_USER (db_ranxin_control)"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname db_ranxin_control <<-EOSQL
    DO \$\$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '$CONTROL_DB_USER') THEN
        CREATE ROLE "$CONTROL_DB_USER" LOGIN PASSWORD '$CONTROL_DB_PASSWORD';
      ELSE
        ALTER ROLE "$CONTROL_DB_USER" LOGIN PASSWORD '$CONTROL_DB_PASSWORD';
      END IF;
    END
    \$\$;
    GRANT CONNECT ON DATABASE db_ranxin_control TO "$CONTROL_DB_USER";
    GRANT USAGE ON SCHEMA public TO "$CONTROL_DB_USER";
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "$CONTROL_DB_USER";
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO "$CONTROL_DB_USER";
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "$CONTROL_DB_USER";
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT USAGE, SELECT ON SEQUENCES TO "$CONTROL_DB_USER";
EOSQL
else
  echo "[init] WARN: CONTROL_DB_USER/PASSWORD not set, skipping app role creation"
fi

if [ -n "$SKILL_DB_PASSWORD" ]; then
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname db_ranxin_skill <<'EOSQL'
    \getenv skill_password SKILL_DB_PASSWORD
    SELECT format('CREATE ROLE skill_app LOGIN PASSWORD %L', :'skill_password')
      WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'skill_app') \gexec
    REVOKE CONNECT ON DATABASE db_ranxin_skill FROM PUBLIC;
    GRANT CONNECT ON DATABASE db_ranxin_skill TO skill_app;
    GRANT USAGE ON SCHEMA public TO skill_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO skill_app;
EOSQL
fi

if [ -n "$VIEW_DB_USER" ] && [ -n "$VIEW_DB_PASSWORD" ]; then
  echo "[init] creating app role: $VIEW_DB_USER (db_ranxin_view)"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname db_ranxin_view <<-EOSQL
    DO \$\$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '$VIEW_DB_USER') THEN
        CREATE ROLE "$VIEW_DB_USER" LOGIN PASSWORD '$VIEW_DB_PASSWORD';
      ELSE
        ALTER ROLE "$VIEW_DB_USER" LOGIN PASSWORD '$VIEW_DB_PASSWORD';
      END IF;
    END
    \$\$;
    GRANT CONNECT ON DATABASE db_ranxin_view TO "$VIEW_DB_USER";
    GRANT USAGE ON SCHEMA public TO "$VIEW_DB_USER";
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "$VIEW_DB_USER";
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO "$VIEW_DB_USER";
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "$VIEW_DB_USER";
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT USAGE, SELECT ON SEQUENCES TO "$VIEW_DB_USER";
EOSQL
else
  echo "[init] WARN: VIEW_DB_USER/PASSWORD not set, skipping app role creation"
fi

# ------------------------------------------------------------
# 4. DB-Admin 跨库只读账号（用于资产中心浏览各业务库元数据与数据）
# ------------------------------------------------------------
if [ -n "$DB_ADMIN_DB_USER" ] && [ -n "$DB_ADMIN_DB_PASSWORD" ]; then
  echo "[init] creating db-admin role: $DB_ADMIN_DB_USER (cross-db readonly + admin db readwrite)"
  for db in db_ranxin_common db_ranxin_view db_ranxin_tools db_ranxin_memory db_ranxin_control db_ranxin_skill; do
    psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname $db <<-EOSQL
      DO \$\$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '$DB_ADMIN_DB_USER') THEN
          CREATE ROLE "$DB_ADMIN_DB_USER" LOGIN PASSWORD '$DB_ADMIN_DB_PASSWORD';
        ELSE
          ALTER ROLE "$DB_ADMIN_DB_USER" LOGIN PASSWORD '$DB_ADMIN_DB_PASSWORD';
        END IF;
      END
      \$\$;
      GRANT CONNECT ON DATABASE $db TO "$DB_ADMIN_DB_USER";
      GRANT USAGE ON SCHEMA public TO "$DB_ADMIN_DB_USER";
      GRANT SELECT ON ALL TABLES IN SCHEMA public TO "$DB_ADMIN_DB_USER";
      ALTER DEFAULT PRIVILEGES IN SCHEMA public
        GRANT SELECT ON TABLES TO "$DB_ADMIN_DB_USER";
EOSQL
  done
  # db_admin 自身需要读写（任务表、审计表）
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname db_admin <<-EOSQL
    DO \$\$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '$DB_ADMIN_DB_USER') THEN
        CREATE ROLE "$DB_ADMIN_DB_USER" LOGIN PASSWORD '$DB_ADMIN_DB_PASSWORD';
      ELSE
        ALTER ROLE "$DB_ADMIN_DB_USER" LOGIN PASSWORD '$DB_ADMIN_DB_PASSWORD';
      END IF;
    END
    \$\$;
    GRANT CONNECT ON DATABASE db_admin TO "$DB_ADMIN_DB_USER";
    GRANT USAGE ON SCHEMA public TO "$DB_ADMIN_DB_USER";
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "$DB_ADMIN_DB_USER";
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO "$DB_ADMIN_DB_USER";
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "$DB_ADMIN_DB_USER";
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT USAGE, SELECT ON SEQUENCES TO "$DB_ADMIN_DB_USER";
EOSQL
fi

# ------------------------------------------------------------
# 5. 首次初始化时应用基础 migration（用 superuser，确保 DDL/EXTENSION 权限）
# ------------------------------------------------------------
# 规范：落实 AGENTS.md [DATA] 红线 D5 —— 所有 DDL 以版本化脚本形式
# 集中在 infra/ranxin-data/migrations/ 下，由 superuser 统一执行（SSOT）。
# 业务账号仅有 DML 权限，无法执行 DDL。
# migration 文件挂载在 /migrations（由 docker-compose volumes 配置）
#
# 注意：本节仅在 pgdata-data 卷首次初始化时执行一次（PG entrypoint 机制）。
#       后续新增的 migration 由 DB-Admin Server 启动时的 migrate_business_databases()
#       自动补齐（幂等执行全部 BUSINESS_MIGRATIONS），因此本节列表允许落后于
#       BUSINESS_MIGRATIONS，不会影响最终一致性。保留本节仅为加速首次初始化。
# ------------------------------------------------------------
apply_migration() {
  local db=$1
  local migration_file=$2
  if [ -f "$migration_file" ]; then
    echo "[init] applying migration to $db: $migration_file"
    psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$db" -f "$migration_file"
  else
    echo "[init] WARN: migration file not found for $db: $migration_file"
  fi
}

apply_migration db_ranxin_common /migrations/common/V__1.0.0__init_schema.sql
apply_migration db_ranxin_view   /migrations/view/V__1.0.0__init_schema.sql
apply_migration db_ranxin_tools   /migrations/tools/V__1.0.0__init_schema.sql
apply_migration db_ranxin_tools   /migrations/tools/V__1.1.0__prompt_item_version_archive.sql
apply_migration db_ranxin_memory  /migrations/memory/V__1.0.0__init_schema.sql
apply_migration db_ranxin_control /migrations/control/V__1.0.0__init_schema.sql
apply_migration db_ranxin_control /migrations/control/V__1.0.1__enum_types.sql
apply_migration db_ranxin_control /migrations/control/V__1.0.2__add_build_action.sql

apply_migration db_ranxin_control /migrations/control/V__1.7.0__file_center.sql
apply_migration db_ranxin_control /migrations/control/V__1.8.0__capability_signers.sql
apply_migration db_ranxin_control /migrations/control/V__1.9.0__signers.sql
apply_migration db_ranxin_control /migrations/control/V__1.10.0__signer_claims.sql
apply_migration db_ranxin_skill /migrations/skill/V__1.0.0__skill_library.sql
apply_migration db_ranxin_skill /migrations/skill/V__1.1.0__skill_tags.sql
apply_migration db_ranxin_skill /migrations/skill/V__1.2.0__skill_folders.sql
apply_migration db_ranxin_skill /migrations/skill/V__1.3.0__auto_publish.sql

echo "[init] all databases, extensions, roles, and migrations created."
