use actix_web::{web, HttpMessage, HttpRequest, HttpResponse};
use base64::Engine;
use chrono::{NaiveDate, Utc};
use serde::Deserialize;
use sqlx::PgPool;

use crate::config::Config;
use crate::cos;
use crate::error::AppError;
use crate::modules::auth::middleware;
use crate::modules::auth::model::Claims;
use crate::modules::photo::model::{CyberpunkPhoto, UpdatePhotoRequest, UploadPhotoRequest};
use crate::modules::photo::service;

/// COS 对象 key 前缀（与 ranxin-tools 共用存储桶，按前缀区分项目）
const COS_KEY_PREFIX: &str = "ranxin-view/cyberpunk/";
/// 单图（解码后）上限 7MB：base64 编码后约 9.4MB，加 JSON 开销
/// 仍小于三层 nginx 的 client_max_body_size 10m 传输口径
const MAX_UPLOAD_BYTES: usize = 7 * 1024 * 1024;
/// MIME → 扩展名白名单
const ALLOWED_TYPES: &[(&str, &str)] = &[
    ("image/jpeg", "jpg"),
    ("image/png", "png"),
    ("image/webp", "webp"),
    ("image/gif", "gif"),
];

#[derive(Deserialize)]
pub struct ListQuery {
    /// true 时返回全部状态（含 hidden/deleted），需要鉴权；默认仅 active（公开）
    pub all: Option<bool>,
}

/// 从请求扩展中取出操作者（JWT 用户名或 MCP client_name）
fn actor_of(req: &HttpRequest) -> String {
    req.extensions()
        .get::<Claims>()
        .map(|c| c.sub.clone())
        .unwrap_or_default()
}

/// 是否为 API Key 调用（MCP 自动处理链路），用于 source 字段登记
fn is_api_key_call(req: &HttpRequest) -> bool {
    req.extensions()
        .get::<Claims>()
        .map(|c| c.role == "api_key")
        .unwrap_or(false)
}

fn ensure_cos_ready(config: &Config) -> Result<(), AppError> {
    if !config.cos_enabled() {
        return Err(AppError::BadRequest(
            "COS 未配置：请在 ranxin-view/.env 中设置 COS_SECRET_ID/COS_SECRET_KEY/COS_BUCKET/COS_REGION".into(),
        ));
    }
    Ok(())
}

/// 解析 base64 图片数据（容错剥离 data URL 前缀）并校验大小
fn decode_image_data(data_base64: &str) -> Result<Vec<u8>, AppError> {
    let payload = data_base64
        .trim()
        .split_once(",")
        .filter(|(prefix, _)| prefix.starts_with("data:"))
        .map(|(_, data)| data)
        .unwrap_or_else(|| data_base64.trim());

    let bytes = base64::engine::general_purpose::STANDARD
        .decode(payload)
        .map_err(|_| AppError::BadRequest("data_base64 不是合法的 base64 编码".into()))?;

    if bytes.is_empty() {
        return Err(AppError::BadRequest("图片内容为空".into()));
    }
    if bytes.len() > MAX_UPLOAD_BYTES {
        return Err(AppError::BadRequest(format!(
            "图片超过大小上限 {} MB",
            MAX_UPLOAD_BYTES / 1024 / 1024
        )));
    }
    Ok(bytes)
}

/// 解析日记日期（严格 YYYY-MM-DD）
fn parse_diary_date(s: &str) -> Result<NaiveDate, AppError> {
    NaiveDate::parse_from_str(s, "%Y-%m-%d")
        .map_err(|_| AppError::BadRequest(format!("diary_date 格式错误：{}（应为 YYYY-MM-DD）", s)))
}

/// 生成 COS 对象名：YYYY-MM-DD_HHMMSS-XXXX.ext（与 ranxin-tools gilbert 命名规范一致）
///
/// 随机后缀取自纳秒熵（hex 4 位），避免引入额外 rand 依赖。
fn generate_object_name(ext: &str) -> String {
    let now = Utc::now();
    let nanos = now.timestamp_subsec_nanos();
    let rand4 = format!("{:04X}", nanos & 0xFFFF);
    format!("{}-{}.{}", now.format("%Y-%m-%d_%H%M%S"), rand4, ext)
}

/// GET /api/photos?all=true
///
/// 公开画廊读取路径（默认仅 active）；`all=true` 需要鉴权，供管理端与 MCP。
pub async fn list_photos(
    req: HttpRequest,
    query: web::Query<ListQuery>,
    pool: web::Data<PgPool>,
    config: web::Data<Config>,
) -> Result<HttpResponse, AppError> {
    let all = query.all.unwrap_or(false);
    if all {
        middleware::authenticate(&req, config.as_ref()).await?;
    }
    let photos = service::list_photos(&pool, all).await?;
    Ok(HttpResponse::Ok().json(photos))
}

/// POST /api/photos/upload
///
/// 服务端代理上传：鉴权（JWT 或 X-API-Key）→ base64 解码 → 预签名 PUT 到 COS → 入库。
/// 统一服务端上传链路：管理端与后续 MCP 自动处理共用同一端点与校验规则。
pub async fn upload_photo(
    req: HttpRequest,
    pool: web::Data<PgPool>,
    config: web::Data<Config>,
    body: web::Json<UploadPhotoRequest>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, config.as_ref()).await?;
    ensure_cos_ready(&config)?;

    let mime = body.content_type.trim().to_lowercase();
    let (_, ext) = ALLOWED_TYPES
        .iter()
        .find(|(t, _)| *t == mime)
        .ok_or_else(|| {
            AppError::BadRequest(format!(
                "不支持的图片类型 {}，仅允许 jpeg/png/webp/gif",
                mime
            ))
        })?;

    let bytes = decode_image_data(&body.data_base64)?;

    // 日记日期：缺省为上传当天（UTC），显式传入则按 YYYY-MM-DD 解析
    let diary_date = match body.diary_date.as_deref().map(str::trim) {
        None | Some("") => Some(Utc::now().date_naive()),
        Some(s) => Some(parse_diary_date(s)?),
    };

    let actor = actor_of(&req);
    let source = if is_api_key_call(&req) { "mcp" } else { "manual" };
    let object_name = generate_object_name(ext);
    let cos_key = format!("{}{}", COS_KEY_PREFIX, object_name);

    // 服务端直传 COS（预签名 content-type 与请求头一致）
    let cos_url = cos::put_cos_object(&config, &cos_key, &mime, bytes).await?;

    // HEAD 复核对象真实大小（权威值）；HEAD 失败不阻断上传，回退为 0
    let size_bytes = cos::head_cos_object(&config, &cos_key).await.unwrap_or(0);

    let photo = CyberpunkPhoto {
        id: 0,
        cos_key,
        cos_url,
        filename: body.filename.trim().to_string(),
        title: body.title.as_deref().unwrap_or("").trim().to_string(),
        description: body.description.as_deref().unwrap_or("").trim().to_string(),
        diary_date,
        width: body.width.unwrap_or(0).max(0),
        height: body.height.unwrap_or(0).max(0),
        size_bytes,
        mime_type: mime,
        sort_order: 0,
        status: "active".to_string(),
        source: source.to_string(),
        uploaded_by: actor,
        created_at: Utc::now(),
        updated_at: Utc::now(),
    };

    let saved = service::insert_photo(&pool, &photo).await?;
    log::info!(
        "photo uploaded: id={} key={} size={} by={}",
        saved.id,
        saved.cos_key,
        saved.size_bytes,
        saved.uploaded_by
    );

    Ok(HttpResponse::Created().json(saved))
}

/// PUT /api/photos/{id} — 部分更新元数据（title/description/diary_date/sort_order/status）
///
/// diary_date 语义：不传 = 不修改；传空串 = 清空日期；传日期 = 设置（严格 YYYY-MM-DD）。
pub async fn update_photo(
    req: HttpRequest,
    path: web::Path<i64>,
    pool: web::Data<PgPool>,
    config: web::Data<Config>,
    body: web::Json<UpdatePhotoRequest>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, config.as_ref()).await?;

    if let Some(status) = body.status.as_deref() {
        if !matches!(status, "active" | "hidden" | "deleted") {
            return Err(AppError::BadRequest(
                "status 仅允许 active | hidden | deleted".into(),
            ));
        }
    }
    if let Some(sort) = body.sort_order {
        if sort < 0 {
            return Err(AppError::BadRequest("sort_order 不能为负数".into()));
        }
    }

    let (diary_date_set, diary_date) = match body.diary_date.as_deref().map(str::trim) {
        None => (false, None),
        Some("") => (true, None),
        Some(s) => (true, Some(parse_diary_date(s)?)),
    };

    let updated = service::update_photo(
        &pool,
        path.into_inner(),
        body.title.as_deref(),
        body.description.as_deref(),
        diary_date_set,
        diary_date,
        body.sort_order,
        body.status.as_deref(),
    )
    .await?;
    Ok(HttpResponse::Ok().json(updated))
}

/// DELETE /api/photos/{id} — 软删（status='deleted'），COS 对象保留
pub async fn delete_photo(
    req: HttpRequest,
    path: web::Path<i64>,
    pool: web::Data<PgPool>,
    config: web::Data<Config>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, config.as_ref()).await?;

    let id = path.into_inner();
    let deleted = service::soft_delete(&pool, id).await?;
    if !deleted {
        return Err(AppError::NotFound("photo not found".to_string()));
    }
    Ok(HttpResponse::Ok().json(serde_json::json!({
        "message": "photo deleted",
        "id": id
    })))
}
