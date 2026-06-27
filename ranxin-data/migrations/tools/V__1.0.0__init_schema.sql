-- ============================================================
-- ranxin-tools 专属库 (Postgres: db_ranxin_tools)
-- ============================================================
-- 引擎：PostgreSQL 16
-- 职责：场景管理、推理结果、场景图片、前置 Prompt
-- 抽离自：ranxin-tools/server/src/db.rs
-- ============================================================

-- 场景表
CREATE TABLE IF NOT EXISTS scenes (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(255) NOT NULL,
    description     TEXT,
    prompt_template TEXT NOT NULL DEFAULT '',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 推理结果表
CREATE TABLE IF NOT EXISTS scene_results (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scene_id    UUID NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
    name        VARCHAR(255) NOT NULL,
    notes       TEXT,
    result_meta JSONB,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 场景图片表
CREATE TABLE IF NOT EXISTS scene_images (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scene_id    UUID NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
    result_id   UUID REFERENCES scene_results(id) ON DELETE CASCADE,
    cos_key     VARCHAR(500) NOT NULL,
    cos_url     VARCHAR(1000) NOT NULL,
    filename    VARCHAR(255) NOT NULL,
    caption     TEXT,
    sort_order  INT NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scene_images_scene ON scene_images(scene_id);
CREATE INDEX IF NOT EXISTS idx_scene_images_result ON scene_images(result_id);
CREATE INDEX IF NOT EXISTS idx_scene_results_scene ON scene_results(scene_id);

-- 用户表（tools 子系统内独立账号，与 view/memory 隔离）
CREATE TABLE IF NOT EXISTS users (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username     VARCHAR(100) NOT NULL UNIQUE,
    display_name VARCHAR(255),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 前置 Prompt 表
CREATE TABLE IF NOT EXISTS pre_prompts (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title      VARCHAR(255) NOT NULL,
    content    TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pre_prompts_user ON pre_prompts(user_id);

-- 种子数据：默认 admin 用户（幂等）
INSERT INTO users (username, display_name) VALUES ('admin', 'Administrator')
ON CONFLICT (username) DO NOTHING;
