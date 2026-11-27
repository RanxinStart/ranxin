use serde::Deserialize;
use utoipa::{IntoParams, ToSchema};

/// 列出文件夹，无参数。
#[derive(Debug, Default, Deserialize, ToSchema)]
pub struct ListFolders {}

/// 搜索已发布技能。
#[derive(Debug, Default, Deserialize, ToSchema)]
pub struct SearchSkills {
    /// 关键词，匹配技能名与描述
    #[serde(default)]
    pub query: Option<String>,
    /// 限定文件夹 UUID
    #[serde(default)]
    pub folder_id: Option<String>,
    /// 标签，全部命中才返回
    #[serde(default)]
    pub tags: Option<Vec<String>>,
}

/// 指向某个已发布版本。
#[derive(Debug, Deserialize, ToSchema)]
pub struct SkillRef {
    /// 技能名，小写字母、数字与连字符
    #[schema(example = "cyberpunk-web-design")]
    pub name: String,
    /// 版本号，省略时取最新
    #[serde(default)]
    #[schema(example = "1.0.0")]
    pub version: Option<String>,
}

/// 上传技能包的查询参数。请求体是 `.skill` 文件的原始字节。
#[derive(Debug, Deserialize, ToSchema, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct UploadSkillQuery {
    /// 语义化版本，如 1.2.0
    #[schema(example = "1.2.0")]
    pub version: String,
    /// 逗号分隔的标签，可为空
    #[serde(default)]
    pub tags: Option<String>,
    /// 目标文件夹 UUID，与 create_folder 二选一
    #[serde(default)]
    pub folder_id: Option<String>,
    /// 新建文件夹名的 base64url，与 folder_id 二选一
    #[serde(default)]
    pub create_folder: Option<String>,
}
