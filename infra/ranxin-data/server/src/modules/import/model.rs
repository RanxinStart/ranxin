use serde::{Deserialize, Serialize};

/// 分片上传请求
#[derive(Debug, Deserialize)]
pub struct ChunkUploadRequest {
    pub upload_id: String,      // 整个文件的唯一标识
    pub chunk_index: i32,       // 当前分片序号
    pub total_chunks: i32,      // 总分片数
    pub filename: String,
    pub data: String,           // base64 编码的分片数据
}

/// 分片上传响应
#[derive(Debug, Serialize)]
pub struct ChunkUploadResponse {
    pub upload_id: String,
    pub chunk_index: i32,
    pub received: i32,          // 已接收分片数
    pub complete: bool,         // 是否全部接收完成
}

/// 导入任务创建请求
#[derive(Debug, Deserialize)]
pub struct CreateImportRequest {
    pub asset_id: i32,
    pub upload_id: String,      // 关联分片上传的 upload_id
    pub filename: String,
    pub import_kind: String,    // sql / csv
}

/// 导入任务响应
#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct ImportJobResponse {
    pub id: i64,
    pub status: String,
    pub error_log: Option<String>,
    pub affected_rows: i64,
}
