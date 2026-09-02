-- ============================================================
-- ranxin-agent-memory: 废弃本地 API Key 管理
-- ============================================================
-- 背景：API Key 的签发/吊销已统一迁移至 ranxin-control
-- 统一鉴权中心（control.ranxin.cc → API Key 管理），本库的
-- api_keys 表不再被业务服务读写。
-- 目的：清除历史遗留的明文 key（key_plain 列），避免明文凭证
-- 滞留业务库；表结构保留（不做破坏性 DROP），仅置空敏感列。
-- 幂等性：UPDATE ... WHERE key_plain IS NOT NULL，重复执行无副作用。
-- ============================================================

UPDATE api_keys SET key_plain = NULL WHERE key_plain IS NOT NULL;
