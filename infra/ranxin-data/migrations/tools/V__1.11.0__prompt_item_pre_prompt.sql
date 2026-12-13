-- ============================================================
-- ranxin-tools 前置 Prompt 文本字段
-- ============================================================
-- 职责：把前置 Prompt 从「按 pre_prompt_id 关联」改为场景/结果自带的
--       文本字段 pre_prompt；选择前置时覆盖该字段，随表单一起保存。
-- 说明：pre_prompt_id 列保留用于历史回溯，不再参与新的读写；
--       存量数据按原关联把前置内容回填到 pre_prompt。
-- ============================================================

ALTER TABLE prompt_items ADD COLUMN IF NOT EXISTS pre_prompt TEXT;

UPDATE prompt_items pi
SET pre_prompt = pp.content
FROM pre_prompts pp
WHERE pi.pre_prompt_id = pp.id
  AND pi.pre_prompt IS NULL;
