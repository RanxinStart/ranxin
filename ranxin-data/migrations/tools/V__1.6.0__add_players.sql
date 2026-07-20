-- ============================================================
-- ranxin-tools DNF 玩家库
-- ============================================================
-- 职责：长期存储 DNF 团本竞拍计算器的玩家库，供计算时勾选加入
--       「本次名单」。仅存玩家基本信息（昵称 + 备注），不参与
--       任何业务计算逻辑（计算在浏览器内完成，不持久化）。
--
-- 设计：
--   1. nickname 必填，用于在分摊表中识别玩家
--   2. notes 可选，记录职业/账号/联系方式等额外信息
--   3. sort_order 支持手动排序，默认 0
--   4. 不绑定 user_id（ranxin-tools 无鉴权）
-- ============================================================

CREATE TABLE IF NOT EXISTS players (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nickname        VARCHAR(50) NOT NULL,
    notes           TEXT,
    sort_order      INT NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_players_sort ON players(sort_order, created_at);
