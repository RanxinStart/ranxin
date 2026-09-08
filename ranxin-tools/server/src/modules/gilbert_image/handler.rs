use axum::{
    extract::{Path, State},
    http::HeaderMap,
    Json,
};
use uuid::Uuid;
use crate::{cos, error::AppError, AppState};
use super::{model::*, service};
use serde_json::{json, Value};

/// 单张混淆图大小上限：60MB
///
/// 混淆输出是高熵噪声，PNG 几乎不可压缩（体积约为像素数 × 4 字节），
/// 通用上传的 10MB 上限只够 ~250 万像素，照片场景不可用；
/// COS 单次 PUT 上限 5GB，60MB 安全。
pub const GILBERT_MAX_BYTES: i64 = 60 * 1024 * 1024;

/// COS 对象 key 前缀（app/tool 层级，服务端 SSOT）
pub const KEY_PREFIX: &str = "ranxin-tools/gilbert-obfuscator";

/// 生成时间戳命名图片的上传预签名 URL
///
/// 与公共上传 `/uploads/image` 的差异：
///   1. 不做内容寻址去重——文件名为 `YYYY-MM-DD_HHMMSS-XXXX.png`（客户端本地时间生成），
///      每次保存都是新对象
///   2. 仅接受 image/png（无损是混淆结果可还原的前提）
///   3. 大小上限独立为 60MB（见 GILBERT_MAX_BYTES）
pub async fn generate_upload_url(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<GenUploadUrlReq>,
) -> Result<Json<Value>, AppError> {
    if !limiter_access(&state, &headers).await {
        return Err(AppError::RateLimited("上传过于频繁，请 1 分钟后再试".into()));
    }

    if !is_valid_filename(&req.filename) {
        return Err(AppError::BadRequest(
            "文件名格式必须为 YYYY-MM-DD_HHMMSS-XXXX.png".into(),
        ));
    }

    if req.content_type != "image/png" {
        return Err(AppError::BadRequest(
            "仅支持 PNG 格式（保证混淆结果可无损还原）".into(),
        ));
    }

    if req.size_bytes <= 0 {
        return Err(AppError::BadRequest("size_bytes 必须为正数".into()));
    }
    if req.size_bytes > GILBERT_MAX_BYTES {
        return Err(AppError::PayloadTooLarge(format!(
            "图片超过大小限制（最大 {}MB）",
            GILBERT_MAX_BYTES / (1024 * 1024)
        )));
    }

    let object_key = format!("{}/{}", KEY_PREFIX, req.filename);
    let (upload_url, cos_url) = cos::generate_presigned_url(
        &state.config.cos_secret_id,
        &state.config.cos_secret_key,
        &state.config.cos_bucket,
        &state.config.cos_region,
        &object_key,
        "put",
        3600,
        "image/png",
        state.config.cos_custom_domain.as_deref(),
    );
    Ok(Json(json!({
        "upload_url": upload_url,
        "cos_key": object_key,
        "cos_url": cos_url,
    })))
}

/// 注册保存记录（前端 PUT 成功后调用）
///
/// 校验链：限流 → 文件名格式 → 尺寸合法 → cos_key 与文件名全等（防注册任意对象）
/// → HEAD COS 权威校验存在性与实际大小 → 服务端推导 cos_url → 幂等写入。
pub async fn register(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<RegisterReq>,
) -> Result<Json<GilbertImage>, AppError> {
    if !limiter_access(&state, &headers).await {
        return Err(AppError::RateLimited("上传过于频繁，请 1 分钟后再试".into()));
    }

    if !is_valid_filename(&req.filename) {
        return Err(AppError::BadRequest(
            "文件名格式必须为 YYYY-MM-DD_HHMMSS-XXXX.png".into(),
        ));
    }

    if !(1..=65535).contains(&req.width) || !(1..=65535).contains(&req.height) {
        return Err(AppError::BadRequest("图片尺寸不合法".into()));
    }

    // 全等校验：cos_key 只能是本工具前缀 + 合法文件名，杜绝注册任意 key
    let expected_key = format!("{}/{}", KEY_PREFIX, req.filename);
    if req.cos_key != expected_key {
        return Err(AppError::BadRequest("cos_key 与文件名不匹配".into()));
    }

    // COS 对象权威校验：存在性 + 实际大小（不信任客户端申报）
    let actual_size = cos::head_cos_object(&state, &req.cos_key).await?;
    if actual_size > GILBERT_MAX_BYTES {
        return Err(AppError::PayloadTooLarge(format!(
            "图片超过大小限制（最大 {}MB）",
            GILBERT_MAX_BYTES / (1024 * 1024)
        )));
    }

    // cos_url 由服务端推导（SSOT），与签发上传 URL 时返回的一致
    let cos_url = cos::public_url(
        &state.config.cos_bucket,
        &state.config.cos_region,
        &req.cos_key,
        state.config.cos_custom_domain.as_deref(),
    );

    let img = service::upsert(
        &state.db_pool,
        &req.cos_key,
        &cos_url,
        &req.filename,
        req.width,
        req.height,
        actual_size,
    )
    .await?;
    Ok(Json(img))
}

/// 已保存图片列表
pub async fn list(State(state): State<AppState>) -> Result<Json<Vec<GilbertImage>>, AppError> {
    let items = service::list(&state.db_pool).await?;
    Ok(Json(items))
}

/// 删除保存记录（COS 对象保留）
pub async fn delete(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<Value>, AppError> {
    service::delete(&state.db_pool, id).await?;
    Ok(Json(json!({ "success": true })))
}

/// 限流：复用全局 upload_limiter 实例，但用独立 key 预算（与公共上传互不挤占）
async fn limiter_access(state: &AppState, headers: &HeaderMap) -> bool {
    let ip = crate::modules::upload::limiter::client_ip(headers);
    state
        .upload_limiter
        .is_allowed(&format!("gilbert-upload:{}", ip))
        .await
}

/// 文件名严格校验：YYYY-MM-DD_HHMMSS-XXXX.png（共 26 字符）
///
/// 手工字节位校验，避免为此引入 regex 依赖。
fn is_valid_filename(f: &str) -> bool {
    let b = f.as_bytes();
    f.len() == 26
        && b[0..4].iter().all(u8::is_ascii_digit)      // YYYY
        && b[4] == b'-'
        && b[5..7].iter().all(u8::is_ascii_digit)      // MM
        && b[7] == b'-'
        && b[8..10].iter().all(u8::is_ascii_digit)     // DD
        && b[10] == b'_'
        && b[11..17].iter().all(u8::is_ascii_digit)    // HHMMSS
        && b[17] == b'-'
        && b[18..22].iter().all(u8::is_ascii_alphanumeric) // 4 位随机字符
        && &b[22..26] == b".png"
}
