use crate::modules::skill::{folder::Folder, model::Release};
use serde::{Deserialize, Serialize};
use utoipa::{IntoParams, ToSchema};

/// 列出文件夹，无参数。
#[derive(Debug, Default, Deserialize, ToSchema)]
pub struct ListFolders {}

#[derive(Serialize, ToSchema)]
pub struct CheckedSkill {
    /// 生效的上传包规范版本。
    pub rules_version: &'static str,
    pub name: String,
    pub description: String,
    pub file_count: usize,
    /// 服务端规范化打包后的 SHA-256，与实际上传使用同一算法。
    pub sha256: String,
}

#[derive(Deserialize, ToSchema)]
pub struct SkillName {
    pub name: String,
}

#[derive(Deserialize, ToSchema)]
pub struct FolderFilter {
    #[schema(value_type = Option<String>, format = "uuid")]
    pub folder_id: Option<uuid::Uuid>,
}

#[derive(Deserialize, ToSchema)]
pub struct FolderRef {
    #[schema(value_type = String, format = "uuid")]
    pub folder_id: uuid::Uuid,
}

#[derive(Deserialize, ToSchema)]
pub struct RenameFolder {
    #[schema(value_type = String, format = "uuid")]
    pub folder_id: uuid::Uuid,
    /// 新名称，去掉首尾空白后为 1–80 个字符。
    pub name: String,
}

#[derive(Deserialize, ToSchema)]
pub struct DraftRef {
    #[schema(value_type = String, format = "uuid")]
    pub draft_id: uuid::Uuid,
}

#[derive(Deserialize, ToSchema)]
pub struct PublishDraft {
    #[schema(value_type = String, format = "uuid")]
    pub draft_id: uuid::Uuid,
    /// list_drafts 返回的草稿摘要。
    pub sha256: String,
}

#[derive(Deserialize, ToSchema)]
pub struct ActivateVersion {
    pub name: String,
    pub version: String,
}

#[derive(Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct ImportBundleQuery {
    #[param(value_type = String, format = "uuid")]
    pub folder_id: uuid::Uuid,
    /// 可选。旧技能缺少标签时使用的预设标签，多个标签以半角逗号分隔。
    pub fallback_tags: Option<String>,
}

#[derive(Deserialize, ToSchema)]
pub struct CreateFolder {
    /// 项目文件夹名称，去掉首尾空白后为 1–80 个字符。
    #[schema(example = "ranxin")]
    pub name: String,
    /// 收录边界，去掉首尾空白后为 1–240 个字符。
    #[schema(min_length = 1, max_length = 240)]
    pub description: String,
}

#[derive(Serialize, ToSchema)]
pub struct CreatedFolder {
    /// 用于上传或移动技能的文件夹。
    pub folder: Folder,
    /// 本次是否新建文件夹。同名已存在时为 false。
    pub created: bool,
}


#[derive(Deserialize, ToSchema)]
pub struct UpdateFolderDescription {
    #[schema(value_type = String, format = "uuid")]
    pub folder_id: uuid::Uuid,
    /// 收录边界，去掉首尾空白后为 1–240 个字符。
    #[schema(min_length = 1, max_length = 240)]
    pub description: String,
}

#[derive(Deserialize, ToSchema)]
pub struct UpdateSkillTags {
    pub name: String,
    /// 完整标签列表，至少包含一个预设标签。
    #[schema(min_items = 1)]
    pub tags: Vec<String>,
}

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
    /// 已发布的版本号，省略或 null 时取当前默认发布版（也可能是回滚后的旧版本）
    #[serde(default)]
    #[schema(example = "1.0.0")]
    pub version: Option<String>,
}

/// 上传技能包的查询参数。请求体是 `.skill` 文件的原始字节。
#[derive(Debug, Deserialize, ToSchema, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct UploadSkillQuery {
    /// 三段无前导零的数字版本号，如 1.2.0。
    #[schema(example = "1.2.0")]
    pub version: String,
    /// 至少一个预设标签，多个标签用半角逗号分隔。
    #[schema(example = "development,testing")]
    pub tags: String,
    /// 目标文件夹 UUID，与 create_folder 二选一
    #[serde(default)]
    pub folder_id: Option<String>,
    /// 新建文件夹名的 base64url，与 folder_id 二选一
    #[serde(default)]
    pub create_folder: Option<String>,
    /// 使用 create_folder 时必填，采用 base64url 编码的 UTF-8 收录范围。
    pub folder_description: Option<String>,
}

#[derive(Serialize, ToSchema)]
pub struct FolderList {
    pub folders: Vec<Folder>,
}

#[derive(Serialize, ToSchema)]
pub struct SkillSearchResult {
    pub skills: Vec<Release>,
}

#[derive(Serialize, ToSchema)]
pub struct LoadedSkill {
    pub name: String,
    pub version: String,
    pub sha256: String,
    pub document: String,
    /// 技能包内的路径清单。
    pub resources: Vec<String>,
}

#[derive(ToSchema)]
#[schema(format = "binary")]
pub struct SkillPackageBytes(String);


#[derive(Deserialize, ToSchema)]
pub struct MoveSkill {
    /// 要移动的技能名。
    pub name: String,
    /// 目标文件夹 UUID，由 list_folders 提供。
    pub folder_id: String,
    /// 可选的原文件夹 UUID。当前归属已变更时返回 409。
    pub from_folder_id: Option<String>,
}

#[derive(Serialize, ToSchema)]
pub struct MovedSkill {
    pub name: String,
    #[schema(value_type = String, format = "uuid")]
    pub folder_id: uuid::Uuid,
    /// 本次调用是否实际移动了技能。
    pub moved: bool,
}
