-- ============================================================
-- ranxin-tools 提示词构建台：节点图效果器
-- ============================================================
-- 职责：为分场景节点图增加「效果器」节点类型，并把连线从只能指向
--       具体值节点，扩展为可指向值节点或效果器节点。
-- 说明：幂等且非破坏性；保留旧 composer_scene_links 表及其数据不删除，
--       新增通用连线表并回填，业务账号只需 DML 权限。
-- ============================================================

-- 效果器节点：与具体值节点平级，共用画布坐标
CREATE TABLE IF NOT EXISTS composer_scene_effects (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES composer_workspaces(id) ON DELETE CASCADE,
    kind         VARCHAR(40) NOT NULL CHECK (kind IN ('no-wrap', 'dedupe-lines')),
    position_x   DOUBLE PRECISION NOT NULL DEFAULT 0,
    position_y   DOUBLE PRECISION NOT NULL DEFAULT 0,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_composer_scene_effects_workspace
    ON composer_scene_effects(workspace_id);

-- 通用连线表：两端为任意节点 id（值节点或效果器节点），不设外键以便兼容两类节点
CREATE TABLE IF NOT EXISTS composer_graph_links (
    workspace_id UUID NOT NULL REFERENCES composer_workspaces(id) ON DELETE CASCADE,
    from_node_id UUID NOT NULL,
    to_node_id   UUID NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (workspace_id, from_node_id, to_node_id),
    CHECK (from_node_id <> to_node_id)
);

CREATE INDEX IF NOT EXISTS idx_composer_graph_links_from ON composer_graph_links(workspace_id, from_node_id);
CREATE INDEX IF NOT EXISTS idx_composer_graph_links_to ON composer_graph_links(workspace_id, to_node_id);

-- 回填：把旧连线一次性迁入通用表（幂等）
INSERT INTO composer_graph_links (workspace_id, from_node_id, to_node_id)
SELECT n.workspace_id, l.from_node_id, l.to_node_id
FROM composer_scene_links l
JOIN composer_scene_nodes n ON n.id = l.from_node_id
ON CONFLICT DO NOTHING;
