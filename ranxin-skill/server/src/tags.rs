use serde::Serialize;

#[derive(Serialize)]
pub struct Tag {
    pub id: &'static str,
    pub label: &'static str,
}

macro_rules! taxonomy {
    ($($id:literal => $label:literal),+ $(,)?) => {
        pub const TAGS: &[Tag] = &[$(Tag { id: $id, label: $label }),+];
        pub const SEARCH_DESCRIPTION: &str = concat!(
            "按用户要求搜索已发布技能。query 可省略，folder_id 可用于按文件夹筛选，tags 可选且须全部匹配。可选标签：",
            $(" ", $id, "（", $label, "）"),+, "。"
        );
        pub const UPLOAD_DESCRIPTION: &str = concat!(
            "上传前先调用 list_skill_folders。根据工作项目和 SKILL.md 已知信息判断归属；无法明确判断时，先请用户确认。已有项目传 folder_id；已确认的项目不存在时，传 create_folder（项目名）及必填的 folder_description（收录范围）；通用技能使用共享文件夹 ID。访问受限的技能保留在项目仓库。上传调用方须在打包前自行审阅 SKILL.md、脚本和资源，检查适用范围、敏感信息、命令和副作用，发现问题先修正。完成自审后打包 .skill，再上传为草稿。必须选至少一个标签，允许多选。只提供文件路径或文件名、版本和 tags；切勿读取、编码或传入文件字节。远程工具返回短期 PUT 地址及请求头，本机客户端直接传文件，成功后生成草稿。可选标签：",
            $(" ", $id, "（", $label, "）"),+, "。"
        );
    };
}

taxonomy! {
    "development" => "开发",
    "testing" => "测试与质量",
    "operations" => "运维与部署",
    "data" => "数据与分析",
    "writing" => "写作与文档",
    "research" => "研究与检索",
    "design" => "设计与创作",
    "productivity" => "办公与效率",
    "automation" => "自动化与工作流",
    "agent-tools" => "AI 与工具集成",
}

pub fn validate(ids: &[String], required: bool) -> Result<Vec<String>, String> {
    if ids.is_empty() && required {
        return Err("请至少选择一个标签".into());
    }
    if ids.len() > TAGS.len() || ids.iter().any(|id| !TAGS.iter().any(|tag| tag.id == id)) {
        return Err("标签必须来自预设标签列表".into());
    }
    Ok(TAGS
        .iter()
        .filter(|tag| ids.iter().any(|id| id == tag.id))
        .map(|tag| tag.id.to_owned())
        .collect())
}

pub fn parse(value: Option<&str>, required: bool) -> Result<Vec<String>, String> {
    let ids = value
        .filter(|value| !value.is_empty())
        .map(|value| value.split(',').map(str::to_owned).collect::<Vec<_>>())
        .unwrap_or_default();
    validate(&ids, required)
}

pub fn describe_tools<S>(
    mut router: rmcp::handler::server::tool::ToolRouter<S>,
) -> rmcp::handler::server::tool::ToolRouter<S> {
    for (name, description) in [
        ("search_skills", SEARCH_DESCRIPTION),
        ("upload_skill", UPLOAD_DESCRIPTION),
    ] {
        if let Some(route) = router.map.get_mut(name) {
            route.attr.description = Some(description.into());
        }
    }
    router
}
