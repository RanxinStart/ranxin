-- api_keys 增加用途分类：client（发给外部客户端）/ root（内部服务间共用）
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS kind VARCHAR(16) NOT NULL DEFAULT 'client';

-- 存量回填：id=1（1838a1cc...）是 view/memory 各容器实际使用的内部 key，标记为唯一 root
UPDATE api_keys SET kind = 'root', client_name = 'internal-root' WHERE id = 1;

-- 存量清理：memory-mcp 的 key 从未接入容器（容器实际用的是 root key），且从未被校验过，吊销避免列表出现永久空行
UPDATE api_keys
SET is_revoked = true
WHERE client_name = 'memory-mcp'
  AND key_prefix = '6fa601e1'
  AND last_used_at IS NULL;
