-- ============================================================
-- ranxin-control 统一鉴权 Schema
-- ============================================================
-- 职责：统一用户表、JWT 黑名单、登录日志
-- 规范：脚本必须幂等，可被 DB-Admin 多次安全执行
-- 说明：初始 super_admin 用户由 control server 启动时从 .env
--       读取 CONTROL_ADMIN_USER/CONTROL_ADMIN_PASSWORD 自动播种
-- ============================================================

-- ------------------------------------------------------------
-- 统一用户表（Users）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id              SERIAL PRIMARY KEY,
    username        VARCHAR(64)  NOT NULL,
    password_hash   VARCHAR(255) NOT NULL,
    role            VARCHAR(32)  NOT NULL DEFAULT 'viewer',
    is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
    last_login_at   TIMESTAMPTZ  NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_users_username UNIQUE (username),
    CONSTRAINT chk_users_role CHECK (role IN ('super_admin', 'admin', 'viewer'))
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_is_active ON users(is_active);

-- ------------------------------------------------------------
-- JWT 黑名单表（Token Blacklist）
-- ------------------------------------------------------------
-- 用于主动失效 JWT（登出 / 禁用用户 / 密码修改后吊销全部 token）
-- jti 是 JWT 的唯一标识，过期后由定期清理 job 删除
CREATE TABLE IF NOT EXISTS token_blacklist (
    jti             VARCHAR(64)  PRIMARY KEY,
    user_id         INT          NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at      TIMESTAMPTZ  NOT NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_token_blacklist_expires_at ON token_blacklist(expires_at);
CREATE INDEX IF NOT EXISTS idx_token_blacklist_user_id ON token_blacklist(user_id);

-- ------------------------------------------------------------
-- 登录日志表（Login Logs）
-- ------------------------------------------------------------
-- 记录每次登录尝试（成功/失败），供管理面板查看登录状态
CREATE TABLE IF NOT EXISTS login_logs (
    id              BIGSERIAL    PRIMARY KEY,
    user_id         INT          NULL REFERENCES users(id) ON DELETE SET NULL,
    username        VARCHAR(64)  NOT NULL,
    ip              VARCHAR(64)  NULL,
    user_agent      TEXT         NULL,
    success         BOOLEAN      NOT NULL,
    failure_reason  VARCHAR(255) NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_login_logs_user_id ON login_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_login_logs_created_at ON login_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_login_logs_success ON login_logs(success);

-- ------------------------------------------------------------
-- 触发器：自动更新 users.updated_at
-- ------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();
