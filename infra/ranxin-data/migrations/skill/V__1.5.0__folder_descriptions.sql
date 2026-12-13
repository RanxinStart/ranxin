ALTER TABLE skill_folders ADD COLUMN IF NOT EXISTS description VARCHAR(240);

UPDATE skill_folders
SET description = CASE
    WHEN id = '00000000-0000-0000-0000-000000000001'
        THEN '收录可跨项目复用的技能，例如代码审查、开发环境整理、设计和内容提取。依赖特定项目接口、业务规则或数据格式的技能归入对应项目。'
    WHEN name_key = 'ranxin'
        THEN '收录依赖 Ranxin 服务接口或工作流程的技能，包括博客文档、照片日记和记忆管理。'
    WHEN name_key = 'sczq'
        THEN '收录依赖首创证券业务系统、源码或业务规则的技能，例如业务定义书导出。'
    WHEN name_key = 'mumu-soul-knight'
        THEN '收录面向 MuMu 中《元气骑士》的技能，包括存档读取、校验和皮肤管理。通用 MuMu 调试技能归入共享。'
    ELSE '收录依赖「' || name || '」项目的接口、规则、流程或数据格式的技能。'
END
WHERE description IS NULL;

-- Keep the previous server compatible while the new release rolls out.
ALTER TABLE skill_folders ALTER COLUMN description SET DEFAULT '收录依赖本项目接口、规则、流程或数据格式的技能。';
ALTER TABLE skill_folders ALTER COLUMN description SET NOT NULL;
