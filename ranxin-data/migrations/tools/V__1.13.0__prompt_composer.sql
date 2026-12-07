-- ============================================================
-- ranxin-tools 提示词构建台持久化
-- ============================================================
-- 职责：把角色部位替换状态、分场景分类/标题/正文、节点图与模板
--       从浏览器 localStorage 迁移到 db_ranxin_tools。
-- 说明：幂等且非破坏性；业务账号只拥有 DML 权限。
-- 注意：一次性历史数据导入不放在自动重放迁移中，单独执行导入脚本。
-- ============================================================

CREATE TABLE IF NOT EXISTS composer_workspaces (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug        VARCHAR(50) NOT NULL UNIQUE,
    role_state  JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS composer_scene_categories (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES composer_workspaces(id) ON DELETE CASCADE,
    name         VARCHAR(100) NOT NULL,
    sort_order   INTEGER NOT NULL DEFAULT 0,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_composer_scene_categories_workspace
    ON composer_scene_categories(workspace_id);

CREATE TABLE IF NOT EXISTS composer_scene_values (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id UUID NOT NULL REFERENCES composer_scene_categories(id) ON DELETE CASCADE,
    name        VARCHAR(200) NOT NULL,
    content     TEXT NOT NULL DEFAULT '',
    sort_order  INTEGER NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_composer_scene_values_category
    ON composer_scene_values(category_id);

CREATE TABLE IF NOT EXISTS composer_scene_nodes (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES composer_workspaces(id) ON DELETE CASCADE,
    category_id  UUID NOT NULL REFERENCES composer_scene_categories(id) ON DELETE CASCADE,
    value_id     UUID NOT NULL REFERENCES composer_scene_values(id) ON DELETE CASCADE,
    position_x   DOUBLE PRECISION NOT NULL DEFAULT 0,
    position_y   DOUBLE PRECISION NOT NULL DEFAULT 0,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_composer_scene_nodes_workspace
    ON composer_scene_nodes(workspace_id);
CREATE INDEX IF NOT EXISTS idx_composer_scene_nodes_value
    ON composer_scene_nodes(value_id);

CREATE TABLE IF NOT EXISTS composer_scene_links (
    from_node_id UUID NOT NULL REFERENCES composer_scene_nodes(id) ON DELETE CASCADE,
    to_node_id   UUID NOT NULL REFERENCES composer_scene_nodes(id) ON DELETE CASCADE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (from_node_id, to_node_id),
    CHECK (from_node_id <> to_node_id)
);

CREATE INDEX IF NOT EXISTS idx_composer_scene_links_to
    ON composer_scene_links(to_node_id);

CREATE TABLE IF NOT EXISTS composer_templates (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES composer_workspaces(id) ON DELETE CASCADE,
    name        VARCHAR(100) NOT NULL,
    role_state  JSONB NOT NULL DEFAULT '{}'::jsonb,
    scene_state JSONB NOT NULL DEFAULT '{}'::jsonb,
    graph_state JSONB NOT NULL DEFAULT '{}'::jsonb,
    saved_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_composer_templates_workspace
    ON composer_templates(workspace_id);
