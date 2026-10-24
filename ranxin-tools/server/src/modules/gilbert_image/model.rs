use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

/// Gilbert 混淆器保存记录
///
/// 每次点「保存」都会以时间戳命名上传一个新 COS 对象并写入一条记录。
/// 混淆输出是高熵噪声，同一内容重复保存也是新对象，不走内容寻址去重。
#[derive(Debug, Serialize, FromRow)]
pub struct GilbertImage {
    pub id: Uuid,
    pub cos_key: String,
    pub cos_url: String,
    pub filename: String,
    pub width: i32,
    pub height: i32,
    pub size_bytes: i64,
    pub created_at: DateTime<Utc>,
}

impl crate::cos::CosObjectUrl for GilbertImage {
    fn cos_key(&self) -> &str {
        &self.cos_key
    }
    fn cos_url_mut(&mut self) -> &mut String {
        &mut self.cos_url
    }
}

/// 签发上传预签名 URL 请求
///
/// - `filename`：客户端生成的 `YYYY-MM-DD_HHMMSS-XXXX.png`（本地时间 + 4 位随机字符），
///   服务端按此格式严格校验，作为 COS 对象名的一部分
/// - `content_type`：必须为 image/png（无损格式是混淆结果可还原的前提）
/// - `size_bytes`：前端申报大小，超限在签发前拦截
#[derive(Debug, Deserialize)]
pub struct GenUploadUrlReq {
    pub filename: String,
    pub content_type: String,
    pub size_bytes: i64,
}

/// 注册保存记录请求（前端 PUT 成功后调用）
///
/// `cos_key` 必须与服务端根据 filename 推导的 key 全等（防注册任意对象），
/// `size_bytes` 以服务端 HEAD COS 实际值为准，不信任客户端申报。
#[derive(Debug, Deserialize)]
pub struct RegisterReq {
    pub cos_key: String,
    pub filename: String,
    pub width: i32,
    pub height: i32,
}
