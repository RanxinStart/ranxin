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
            "按用户要求搜索已发布技能。query 可省略，tags 可选且须全部匹配。可选标签：",
            $(" ", $id, "（", $label, "）"),+, "。"
        );
        pub const UPLOAD_DESCRIPTION: &str = concat!(
            "上传预先打好的 .skill 到草稿。必须选至少一个标签，允许多选。只提供文件路径或文件名、版本和 tags；切勿读取、编码或传入文件字节。远程工具返回短期 PUT 地址及请求头，本机客户端直接传文件，成功后生成草稿。可选标签：",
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
