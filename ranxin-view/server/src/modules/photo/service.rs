use chrono::NaiveDate;
use image::DynamicImage;
use serde_json::{json, Map, Value};
use sqlx::PgPool;

use crate::config::Config;
use crate::cos;
use crate::error::AppError;
use crate::modules::photo::model::CyberpunkPhoto;

/// 变体默认质量档：100（无损档）+ 40（列表小图档）
const DEFAULT_RATIOS: [u8; 2] = [100, 40];
/// 单次上传允许的最大变体档数（防滥用）
const MAX_RATIOS: usize = 4;
/// 变体生成像素上限（解码后 RGBA 内存 ≈ 像素数×4B，50MP ≈ 200MB）
const MAX_VARIANT_PIXELS: u64 = 50_000_000;

/// 校验并归一化变体质量档参数。
///
/// 语义：质量百分比（1..=100，100=无损档）；缺省 [100, 40]；
/// 去重但保持传入顺序；空数组 / 超过 4 档 / 越界均返回 400。
pub fn normalize_ratios(ratios: Option<Vec<u8>>) -> Result<Vec<u8>, AppError> {
    let raw = match ratios {
        None => DEFAULT_RATIOS.to_vec(),
        Some(v) => v,
    };
    if raw.is_empty() || raw.len() > MAX_RATIOS {
        return Err(AppError::BadRequest(format!(
            "ratios 需为 1..4 个 1..=100 的质量档"
        )));
    }
    let mut out: Vec<u8> = Vec::with_capacity(raw.len());
    for r in raw {
        if r == 0 || r > 100 {
            return Err(AppError::BadRequest(format!(
                "ratios 含非法档位 {}（应为 1..=100）",
                r
            )));
        }
        if !out.contains(&r) {
            out.push(r);
        }
    }
    Ok(out)
}

/// 动图检测：gif 全量跳过（保守，避免解码只取首帧导致变体丢动画）；
/// animated webp 按 VP8X chunk 的 animation 标志位（payload 首字节 0x02）判断。
fn is_animated(cos_key: &str, bytes: &[u8]) -> bool {
    if cos_key.to_ascii_lowercase().ends_with(".gif") {
        return true;
    }
    bytes.len() > 21 && &bytes[12..16] == b"VP8X" && bytes[20] & 0x02 != 0
}

/// 单个变体的编码产物
struct EncodedVariant {
    ratio: u8,
    ext: &'static str,
    mime: &'static str,
    bytes: Vec<u8>,
}

/// 编码多质量变体（纯内存，不触网）。
///
/// 默认转 webp：ratio >= 100 走无损编码，否则按质量百分比有损编码。
/// webp=false 保持源格式：jpeg 按质量重编码（100=q100），无质量概念的
/// 格式（png / 非动画 webp 源在关转换时）在 100 档直接复用源字节，
/// 低档 webp 源按质量重编码。像素超限 / 解码失败由调用方降级。
fn encode_variants(
    src: &[u8],
    cos_key: &str,
    ratios: &[u8],
    to_webp: bool,
) -> Result<Vec<EncodedVariant>, AppError> {
    let img = image::load_from_memory(src)
        .map_err(|e| AppError::Internal(format!("图片解码失败: {}", e)))?;
    let (w, h) = (img.width() as u64, img.height() as u64);
    if w * h > MAX_VARIANT_PIXELS {
        return Err(AppError::Internal(format!(
            "图片像素超变体生成上限: {}x{}",
            w, h
        )));
    }

    let lower = cos_key.to_ascii_lowercase();
    let source_is_webp = lower.ends_with(".webp");
    let source_is_jpeg = lower.ends_with(".jpg") || lower.ends_with(".jpeg");
    let mut out = Vec::with_capacity(ratios.len());

    for &ratio in ratios {
        let (ext, mime, bytes) = if to_webp || source_is_webp {
            let rgba = img.to_rgba8();
            let encoder = webp::Encoder::from_rgba(
                rgba.as_raw(),
                rgba.width(),
                rgba.height(),
            );
            let mem = if ratio >= 100 {
                encoder.encode_lossless()
            } else {
                encoder.encode(f32::from(ratio))
            };
            ("webp", "image/webp", mem.to_vec())
        } else if source_is_jpeg {
            let rgb = img.to_rgb8();
            let q = ratio.max(1);
            let mut buf = Vec::new();
            image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf, q)
                .encode_image(&DynamicImage::ImageRgb8(rgb))
                .map_err(|e| AppError::Internal(format!("jpeg 编码失败: {}", e)))?;
            ("jpg", "image/jpeg", buf)
        } else {
            // 无质量概念格式（上传白名单下只可能是 png）：各档复用源字节
            // （真无损，零重编码风险；png 无有损质量参数，低档同理）
            ("png", "image/png", src.to_vec())
        };
        out.push(EncodedVariant { ratio, ext, mime, bytes });
    }
    Ok(out)
}

/// 为原图生成多质量变体并上传 COS，返回 variants JSON。
///
/// **全链路降级**：动图跳过、解码/编码/上传失败均只记 warn 并返回
/// 已成功的部分（或 {}），绝不阻断主上传/注册流程。
pub async fn generate_variants(
    config: &Config,
    cos_key: &str,
    src: &[u8],
    ratios: &[u8],
    to_webp: bool,
) -> Value {
    if is_animated(cos_key, src) {
        log::info!("跳过变体生成（动图保动画）: {}", cos_key);
        return json!({});
    }
    let encoded = match encode_variants(src, cos_key, ratios, to_webp) {
        Ok(v) => v,
        Err(e) => {
            log::warn!("变体编码失败（已降级为原图回退）: key={} err={}", cos_key, e);
            return json!({});
        }
    };

    let stem = match cos_key.rfind('.') {
        Some(i) if i > 0 && !cos_key[..i].ends_with('/') => &cos_key[..i],
        _ => {
            log::warn!("变体生成跳过（key 缺少扩展名）: {}", cos_key);
            return json!({});
        }
    };

    let mut map = Map::new();
    for ev in encoded {
        let variant_key = format!("{}_q{}.{}", stem, ev.ratio, ev.ext);
        let size = ev.bytes.len() as i64;
        match cos::put_cos_object(config, &variant_key, ev.mime, ev.bytes).await {
            Ok(url) => {
                map.insert(
                    ev.ratio.to_string(),
                    json!({
                        "cos_key": variant_key,
                        "cos_url": url,
                        "mime_type": ev.mime,
                        "size_bytes": size,
                    }),
                );
            }
            Err(e) => {
                log::warn!("变体上传失败（降级跳过该档）: key={} err={}", variant_key, e);
            }
        }
    }
    Value::Object(map)
}

/// 列出照片。`include_deleted` 为 true 时返回全部（含 hidden/deleted，管理端用），
/// 否则仅返回 active（画廊公开读取路径）。
pub async fn list_photos(
    pool: &PgPool,
    include_deleted: bool,
) -> Result<Vec<CyberpunkPhoto>, AppError> {
    let photos = sqlx::query_as::<_, CyberpunkPhoto>(
        r#"
        SELECT * FROM cyberpunk_photos
        WHERE $1::bool OR status = 'active'
        ORDER BY sort_order ASC, id ASC
        "#,
    )
    .bind(include_deleted)
    .fetch_all(pool)
    .await?;
    Ok(photos)
}

pub async fn get_by_id(pool: &PgPool, id: i64) -> Result<CyberpunkPhoto, AppError> {
    let photo = sqlx::query_as::<_, CyberpunkPhoto>(
        "SELECT * FROM cyberpunk_photos WHERE id = $1",
    )
    .bind(id)
    .fetch_one(pool)
    .await?;
    Ok(photo)
}

pub async fn insert_photo(
    pool: &PgPool,
    photo: &CyberpunkPhoto,
) -> Result<CyberpunkPhoto, AppError> {
    let row = sqlx::query_as::<_, CyberpunkPhoto>(
        r#"
        INSERT INTO cyberpunk_photos
            (cos_key, cos_url, filename, title, description, diary_date, width, height,
             size_bytes, mime_type, sort_order, status, source, uploaded_by, variants)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
        ON CONFLICT (cos_key) DO UPDATE
            SET cos_url     = EXCLUDED.cos_url,
                filename    = EXCLUDED.filename,
                title       = EXCLUDED.title,
                description = EXCLUDED.description,
                diary_date  = EXCLUDED.diary_date,
                width       = EXCLUDED.width,
                height      = EXCLUDED.height,
                size_bytes  = EXCLUDED.size_bytes,
                mime_type   = EXCLUDED.mime_type,
                status      = 'active',
                variants    = EXCLUDED.variants
        RETURNING *
        "#,
    )
    .bind(&photo.cos_key)
    .bind(&photo.cos_url)
    .bind(&photo.filename)
    .bind(&photo.title)
    .bind(&photo.description)
    .bind(photo.diary_date)
    .bind(photo.width)
    .bind(photo.height)
    .bind(photo.size_bytes)
    .bind(&photo.mime_type)
    .bind(photo.sort_order)
    .bind(&photo.status)
    .bind(&photo.source)
    .bind(&photo.uploaded_by)
    .bind(&photo.variants)
    .fetch_one(pool)
    .await?;
    Ok(row)
}

/// 部分更新（None 不修改）。返回更新后的记录；目标不存在或已删除返回 NotFound。
///
/// diary_date 采用「set 标志 + 值」双参数：`diary_date_set=false` 表示不修改，
/// `true` 时应用 `diary_date`（可为 NULL 表示清空，供前端传空串）。
pub async fn update_photo(
    pool: &PgPool,
    id: i64,
    title: Option<&str>,
    description: Option<&str>,
    diary_date_set: bool,
    diary_date: Option<NaiveDate>,
    sort_order: Option<i32>,
    status: Option<&str>,
) -> Result<CyberpunkPhoto, AppError> {
    let row = sqlx::query_as::<_, CyberpunkPhoto>(
        r#"
        UPDATE cyberpunk_photos SET
            title       = COALESCE($2, title),
            description = COALESCE($3, description),
            diary_date  = CASE WHEN $4::bool THEN $5::date ELSE diary_date END,
            sort_order  = COALESCE($6, sort_order),
            status      = COALESCE($7, status)
        WHERE id = $1 AND status != 'deleted'
        RETURNING *
        "#,
    )
    .bind(id)
    .bind(title)
    .bind(description)
    .bind(diary_date_set)
    .bind(diary_date)
    .bind(sort_order)
    .bind(status)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound("photo not found".to_string()))?;
    Ok(row)
}

/// 软删（COS 对象保留）。返回是否命中。
pub async fn soft_delete(pool: &PgPool, id: i64) -> Result<bool, AppError> {
    let result = sqlx::query(
        "UPDATE cyberpunk_photos SET status = 'deleted' WHERE id = $1 AND status != 'deleted'",
    )
    .bind(id)
    .execute(pool)
    .await?;
    Ok(result.rows_affected() > 0)
}

/// 直传注册：按 id 查库无意义，直接以完整字段入库（幂等，复用 insert 的
/// ON CONFLICT (cos_key) DO UPDATE 语义）
pub async fn register_photo(
    pool: &PgPool,
    photo: &CyberpunkPhoto,
) -> Result<CyberpunkPhoto, AppError> {
    insert_photo(pool, photo).await
}
