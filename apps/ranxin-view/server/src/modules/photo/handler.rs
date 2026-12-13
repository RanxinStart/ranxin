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
use crate::modules::photo::model::{
    CreateUploadUrlRequest, CreateUploadUrlResult, CyberpunkPhoto, RegisterPhotoRequest,
    UpdatePhotoRequest, UploadPhotoRequest,
};
use crate::modules::photo::service;

/// COS 对象 key 前缀（与 ranxin-tools 共用存储桶，按前缀区分项目）
const COS_KEY_PREFIX: &str = "ranxin-view/cyberpunk/";
/// 单图（解码后）上限 7MB：base64 编码后约 9.4MB，加 JSON 开销
/// 仍小于三层 nginx 的 client_max_body_size 10m 传输口径（仅 base64 兜底链路）
const MAX_UPLOAD_BYTES: usize = 7 * 1024 * 1024;
/// 直传模式单图上限 50MB（字节流直达 COS，不经 nginx；注册时以 HEAD 权威校验）
const MAX_DIRECT_UPLOAD_BYTES: usize = 50 * 1024 * 1024;
/// 预签名上传 URL 有效期（秒）
const UPLOAD_URL_TTL_SECS: i64 = 3600;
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
            "COS 未配置：请在 apps/ranxin-view/.env 中设置 COS_SECRET_ID/COS_SECRET_KEY/COS_BUCKET/COS_REGION".into(),
        ));
    }
    Ok(())
}

/// 校验 cos_key 属于本服务颁发：前缀锁定 + 对象名与服务端生成格式严格一致
fn ensure_key_owned(_config: &Config, cos_key: &str) -> Result<(), AppError> {
    let object_name = cos_key
        .strip_prefix(COS_KEY_PREFIX)
        .ok_or_else(|| AppError::BadRequest("cos_key 前缀非法".into()))?;
    ensure_object_name_format(object_name)?;
    Ok(())
}

/// 校验对象名格式与 `generate_object_name` 输出一致：`YYYY-MM-DD_HHMMSS-XXXX.ext`
///
/// 手工字节校验（避免引入 regex 依赖），XXXX 为 4 位十六进制大写。
fn ensure_object_name_format(name: &str) -> Result<(), AppError> {
    let Some((stem, ext)) = name.split_once('.') else {
        return Err(AppError::BadRequest("cos_key 缺少扩展名".into()));
    };
    if !ALLOWED_TYPES.iter().any(|(_, e)| *e == ext) {
        return Err(AppError::BadRequest(format!("cos_key 扩展名 .{ext} 非法")));
    }
    let b = stem.as_bytes();
    // "2026-09-21_101010-AB12" 共 22 字符
    if b.len() != 22 {
        return Err(AppError::BadRequest("cos_key 对象名长度非法".into()));
    }
    let digit = |i: usize| b[i].is_ascii_digit();
    let sep = |i: usize, c: u8| b[i] == c;
    // 十六进制大写位：数字或 A-F（注意 '0'-'9' 不是 uppercase，不能用 is_ascii_uppercase 单判）
    let hex = |i: usize| b[i].is_ascii_digit() || matches!(b[i], b'A'..=b'F');
    let ok = (0..4).all(digit)
        && sep(4, b'-')
        && digit(5)
        && digit(6)
        && sep(7, b'-')
        && digit(8)
        && digit(9)
        && sep(10, b'_')
        && (11..17).all(digit)
        && sep(17, b'-')
        && (18..22).all(hex);
    if !ok {
        return Err(AppError::BadRequest(
            "cos_key 对象名格式非法（必须由 upload-url 颁发）".into(),
        ));
    }
    Ok(())
}

/// 从 cos_key 推断 MIME 类型（扩展名 → 白名单反查）
fn mime_from_key(cos_key: &str) -> Option<String> {
    let ext = cos_key.rsplit('.').next()?;
    ALLOWED_TYPES
        .iter()
        .find(|(_, e)| *e == ext)
        .map(|(mime, _)| mime.to_string())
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn object_name_format_accepts_generated() {
        let generated = generate_object_name("jpg");
        assert!(
            ensure_object_name_format(&generated).is_ok(),
            "server 生成的对象名必须通过校验: {generated}"
        );
    }

    #[test]
    fn object_name_format_rejects_garbage() {
        assert!(ensure_object_name_format("evil/../../etc.jpg").is_err());
        assert!(ensure_object_name_format("2026-9-21_070223-74DF.jpg").is_err());
        assert!(ensure_object_name_format("2026-09-21_070223-74DF.txt").is_err());
    }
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
    if all || req.headers().contains_key("X-MCP-Delegation") {
        middleware::authenticate(&req, config.as_ref()).await?;
    } else {
        middleware::touch_api_key_if_present(&req, config.as_ref());
    }
    let photos = service::list_photos(&pool, all).await?;
    Ok(HttpResponse::Ok().json(photos))
}

/// POST /api/photos/upload-url — 两步直传第一步：颁发 COS 预签名 PUT URL
///
/// 适用 AI 客户端（MCP）：图片字节流由客户端执行工具直接 PUT 到 COS，
/// 完全不经过 LLM 上下文。注册走 POST /api/photos。
pub async fn create_upload_url(
    req: HttpRequest,
    config: web::Data<Config>,
    body: web::Json<CreateUploadUrlRequest>,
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

    // 声明大小提前拦截（真实大小在注册时以 HEAD 权威校验）
    if let Some(size) = body.size_bytes {
        if size > MAX_DIRECT_UPLOAD_BYTES as i64 {
            return Err(AppError::BadRequest(format!(
                "图片超过大小上限 {} MB（直传模式）",
                MAX_DIRECT_UPLOAD_BYTES / 1024 / 1024
            )));
        }
    }

    let object_name = generate_object_name(ext);
    let cos_key = format!("{}{}", COS_KEY_PREFIX, object_name);

    let (upload_url, cos_url) =
        cos::generate_presigned_upload_url(&config, &cos_key, &mime, UPLOAD_URL_TTL_SECS);

    let mut headers = std::collections::HashMap::new();
    headers.insert("Content-Type".to_string(), mime.clone());

    log::info!("photo upload-url issued: key={} by={}", cos_key, actor_of(&req));

    Ok(HttpResponse::Created().json(CreateUploadUrlResult {
        upload_url,
        cos_key,
        cos_url,
        method: "PUT".to_string(),
        headers,
        expires_in: UPLOAD_URL_TTL_SECS,
    }))
}

/// POST /api/photos — 两步直传第二步：注册入库
///
/// 校验链（与 ranxin-tools gilbert 注册同款）：
/// cos_key 前缀锁定 + 对象名格式严格匹配（服务端颁发格式）+ HEAD COS
/// 确认对象真实存在并回填权威大小。
pub async fn register_photo(
    req: HttpRequest,
    pool: web::Data<PgPool>,
    config: web::Data<Config>,
    body: web::Json<RegisterPhotoRequest>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, config.as_ref()).await?;
    ensure_cos_ready(&config)?;

    let cos_key = body.cos_key.trim().to_string();
    ensure_key_owned(&config, &cos_key)?;

    // HEAD 复核：对象必须真实存在（防伪造 key 注册），并取权威大小
    let size_bytes = cos::head_cos_object(&config, &cos_key).await?;
    if size_bytes as usize > MAX_DIRECT_UPLOAD_BYTES {
        return Err(AppError::BadRequest(format!(
            "图片超过大小上限 {} MB（直传模式）",
            MAX_DIRECT_UPLOAD_BYTES / 1024 / 1024
        )));
    }

    // 日记日期：缺省为当天
    let diary_date = match body.diary_date.as_deref().map(str::trim) {
        None | Some("") => Some(Utc::now().date_naive()),
        Some(s) => Some(parse_diary_date(s)?),
    };

    // 变体参数校验（非法直接 400，不触 COS）
    let ratios = service::normalize_ratios(body.ratios.clone())?;
    let to_webp = body.webp.unwrap_or(true);

    let actor = actor_of(&req);
    let source = if is_api_key_call(&req) { "mcp" } else { "manual" };
    let mime = mime_from_key(&cos_key).unwrap_or_else(|| "application/octet-stream".to_string());

    // 拉取原图生成多质量变体（内部全链路降级，失败仅 warn 不阻断注册）
    let variants = match cos::get_cos_object(&config, &cos_key).await {
        Ok(src) => service::generate_variants(&config, &cos_key, &src, &ratios, to_webp).await,
        Err(e) => {
            log::warn!("注册时拉取原图失败，变体降级为空: key={} err={}", cos_key, e);
            serde_json::json!({})
        }
    };

    let photo = CyberpunkPhoto {
        id: 0,
        cos_key: cos_key.clone(),
        cos_url: cos::public_url(
            &config.cos_bucket,
            &config.cos_region,
            &cos_key,
            config.cos_custom_domain.as_deref(),
        ),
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
        variants,
        created_at: Utc::now(),
        updated_at: Utc::now(),
    };

    let saved = service::register_photo(&pool, &photo).await?;
    log::info!(
        "photo registered: id={} key={} size={} by={}",
        saved.id,
        saved.cos_key,
        saved.size_bytes,
        saved.uploaded_by
    );

    Ok(HttpResponse::Created().json(saved))
}

/// POST /api/photos/upload
///
/// 服务端代理上传：鉴权（JWT 或 X-API-Key）→ base64 解码 → 预签名 PUT 到 COS → 入库。
/// 小文件兜底链路（≤7MB）；大文件请走 upload-url 两步直传（不占 AI 上下文）。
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

    // 变体参数校验（非法直接 400，不触 COS）
    let ratios = service::normalize_ratios(body.ratios.clone())?;
    let to_webp = body.webp.unwrap_or(true);

    let actor = actor_of(&req);
    let source = if is_api_key_call(&req) { "mcp" } else { "manual" };
    let object_name = generate_object_name(ext);
    let cos_key = format!("{}{}", COS_KEY_PREFIX, object_name);

    // 服务端直传 COS（预签名 content-type 与请求头一致）
    let cos_url = cos::put_cos_object(&config, &cos_key, &mime, bytes.clone()).await?;

    // HEAD 复核对象真实大小（权威值）；HEAD 失败不阻断上传，回退为 0
    let size_bytes = cos::head_cos_object(&config, &cos_key).await.unwrap_or(0);

    // 生成多质量变体（内部全链路降级，失败仅 warn 不阻断上传）
    let variants = service::generate_variants(&config, &cos_key, &bytes, &ratios, to_webp).await;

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
        variants,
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

