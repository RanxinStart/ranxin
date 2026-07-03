-- ============================================================
-- ranxin-tools Prompt Item 版本迭代与生成归档
-- ============================================================
-- 职责：新增 prompt_items / prompt_versions / generation_runs /
--       generation_run_images 表，旧 scenes / scene_results / scene_images
--       表保持不动仅废弃。
-- ============================================================

-- Prompt Item 表：核心实体，代表一个要迭代保留的 prompt
CREATE TABLE IF NOT EXISTS prompt_items (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(255) NOT NULL,
    description     TEXT,
    current_prompt  TEXT NOT NULL DEFAULT '',
    pre_prompt_id   UUID REFERENCES pre_prompts(id) ON DELETE SET NULL,
    effect_rating   SMALLINT CHECK (effect_rating IN (1, 2, 3)),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_prompt_items_pre_prompt ON prompt_items(pre_prompt_id);

-- Prompt Version 表：记录 prompt 迭代历史（类型1 文本迭代、类型2 看图改 prompt）
CREATE TABLE IF NOT EXISTS prompt_versions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    prompt_item_id  UUID NOT NULL REFERENCES prompt_items(id) ON DELETE CASCADE,
    version_number  INT NOT NULL,
    source_type     VARCHAR(50) NOT NULL CHECK (source_type IN ('text_iterate', 'image_to_prompt')),
    input_prompt    TEXT NOT NULL DEFAULT '',
    output_prompt   TEXT NOT NULL DEFAULT '',
    input_image_url VARCHAR(1000),
    effect_rating   SMALLINT CHECK (effect_rating IN (1, 2, 3)),
    notes           TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (prompt_item_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_prompt_versions_item ON prompt_versions(prompt_item_id);

-- Generation Run 表：类型3 图片生成归档
CREATE TABLE IF NOT EXISTS generation_runs (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    prompt_item_id      UUID NOT NULL REFERENCES prompt_items(id) ON DELETE CASCADE,
    prompt_version_id   UUID REFERENCES prompt_versions(id) ON DELETE SET NULL,
    input_image_url     VARCHAR(1000),
    effect_rating       SMALLINT CHECK (effect_rating IN (1, 2, 3)),
    notes               TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_generation_runs_item ON generation_runs(prompt_item_id);
CREATE INDEX IF NOT EXISTS idx_generation_runs_version ON generation_runs(prompt_version_id);

-- Generation Run 图片表：一个 run 可有多张输出图
CREATE TABLE IF NOT EXISTS generation_run_images (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id      UUID NOT NULL REFERENCES generation_runs(id) ON DELETE CASCADE,
    cos_key     VARCHAR(500) NOT NULL,
    cos_url     VARCHAR(1000) NOT NULL,
    filename    VARCHAR(255),
    sort_order  INT NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_generation_run_images_run ON generation_run_images(run_id);
