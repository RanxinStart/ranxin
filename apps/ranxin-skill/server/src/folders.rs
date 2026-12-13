use rmcp::schemars::{self, JsonSchema};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

pub const SHARED_ID: Uuid = Uuid::from_u128(1);

#[derive(Clone, Debug, Default, Deserialize, Serialize, JsonSchema)]
#[schemars(crate = "schemars")]
pub struct Destination {
    /// ID returned by list_skill_folders. Use the shared folder ID for a reusable skill.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub folder_id: Option<String>,
    /// Name of a confirmed project to create when list_skill_folders finds no match.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub create_folder: Option<String>,
    /// Required when creating a project folder. Describes its scope.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub folder_description: Option<String>,
}

pub enum Target {
    Existing(Uuid),
    New { name: String, description: String },
}

pub fn validate_project_name(name: &str) -> Result<&str, String> {
    let name = name.trim();
    if name.is_empty()
        || name.chars().count() > 80
        || name.chars().any(char::is_control)
        || name == "共享"
        || name.eq_ignore_ascii_case("shared")
    {
        return Err("项目文件夹名称无效".into());
    }
    Ok(name)
}

impl Destination {
    pub fn validate(&self) -> Result<Target, String> {
        match (self.folder_id.as_deref(), self.create_folder.as_deref(), self.folder_description.as_deref()) {
            (Some(id), None, None) => Uuid::parse_str(id)
                .map(Target::Existing)
                .map_err(|_| "技能文件夹 ID 无效".into()),
            (None, Some(name), description) => Ok(Target::New {
                name: validate_project_name(name)?.into(),
                description: validate_description(description.unwrap_or_default())?.into(),
            }),
            _ => Err("请先查询文件夹并确认归属；填写 folder_id 或 create_folder（二选一）".into()),
        }
    }
}

pub fn validate_description(description: &str) -> Result<&str, String> {
    let description = description.trim();
    if description.is_empty() || description.chars().count() > 240 || description.chars().any(char::is_control) {
        return Err("请填写 1–240 个字符的文件夹描述，说明收录范围".into());
    }
    Ok(description)
}

#[cfg(test)]
mod tests {
    use super::validate_project_name;

    #[test]
    fn normalizes_and_validates_project_folder_names() {
        assert_eq!(validate_project_name("  Ranxin  "), Ok("Ranxin"));
        assert!(validate_project_name(&"文".repeat(80)).is_ok());
        assert!(validate_project_name(&"文".repeat(81)).is_err());
        for name in [" ", "共享", " ShArEd ", "项目\n名称"] {
            assert!(validate_project_name(name).is_err());
        }
    }
}
