use hmac::{Hmac, Mac};
use sha1::{Digest, Sha1};
use chrono::Utc;

use crate::config::Config;
use crate::error::AppError;

type HmacSha1 = Hmac<Sha1>;

/// 对字符串进行 URL 编码（COS 签名要求）
/// 保留字母、数字、-、_、.、~，其余字符编码为 %XX
fn urlencode(s: &str) -> String {
    let mut result = String::new();
    for byte in s.bytes() {
        match byte {
            b'a'..=b'z' | b'A'..=b'Z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                result.push(byte as char);
            }
            _ => {
                result.push_str(&format!("%{:02X}", byte));
            }
        }
    }
    result
}

/// 解析 COS 访问 host：自定义域名优先（剥离 scheme 与末尾斜杠），否则默认源站域名
fn resolve_host(bucket: &str, region: &str, custom_domain: Option<&str>) -> String {
    match custom_domain {
        Some(d) => {
            // 容错：用户可能在 env 里写了带 scheme 的值
            d.trim_start_matches("https://")
                .trim_start_matches("http://")
                .trim_end_matches('/')
                .to_string()
        }
        None => format!("{}.cos.{}.myqcloud.com", bucket, region),
    }
}

/// 对象 key 归一化为以 `/` 开头的路径
fn normalize_key_path(object_key: &str) -> String {
    if object_key.starts_with('/') {
        object_key.to_string()
    } else {
        format!("/{}", object_key)
    }
}

/// 生成对象的公网访问 URL（无签名，供前端展示/加载，需存储桶公读或自定义域名）
pub fn public_url(
    bucket: &str,
    region: &str,
    object_key: &str,
    custom_domain: Option<&str>,
) -> String {
    let host = resolve_host(bucket, region, custom_domain);
    format!("https://{}{}", host, normalize_key_path(object_key))
}

/// 生成 COS 预签名 **PUT 上传 URL**（两步直传第一步：客户端直传对象存储）
///
/// 返回 (upload_url, cos_url)；签名绑定 content-type，客户端 PUT 时
/// 必须携带相同的 Content-Type 头。
pub fn generate_presigned_upload_url(
    config: &Config,
    object_key: &str,
    content_type: &str,
    duration_secs: i64,
) -> (String, String) {
    generate_presigned_url(config, object_key, "put", duration_secs, content_type)
}

/// 生成腾讯云 COS 预签名 URL，返回 (signed_url, cos_url)
///
/// 签名串中的 host 与请求 host 保持一致（含自定义域名场景）。
/// `content_type` 为空串时不签 content-type（HEAD 校验场景：对 HEAD 请求
/// 发送 content-type 头会导致 COS 响应剥离 Content-Length）。
fn generate_presigned_url(
    config: &Config,
    object_key: &str,
    method: &str,
    duration_secs: i64,
    content_type: &str,
) -> (String, String) {
    let host = resolve_host(
        &config.cos_bucket,
        &config.cos_region,
        config.cos_custom_domain.as_deref(),
    );
    let path = normalize_key_path(object_key);

    let method = method.to_lowercase();
    let start_timestamp = Utc::now().timestamp();
    let end_timestamp = start_timestamp + duration_secs;
    let sign_time = format!("{};{}", start_timestamp, end_timestamp);
    let key_time = sign_time.clone();

    let mut mac = HmacSha1::new_from_slice(config.cos_secret_key.as_bytes())
        .expect("HMAC accepts any key length");
    mac.update(key_time.as_bytes());
    let sign_key = hex::encode(mac.finalize().into_bytes());

    let http_parameters = "";
    // COS 签名要求：header 用 & 分隔，value 需 URL 编码，key 按字典序排列
    let (http_headers, header_list) = if content_type.is_empty() {
        (format!("host={}", urlencode(&host)), "host".to_string())
    } else {
        (
            format!(
                "content-type={}&host={}",
                urlencode(content_type),
                urlencode(&host)
            ),
            "content-type;host".to_string(),
        )
    };
    let http_string = format!("{}\n{}\n{}\n{}\n", method, path, http_parameters, http_headers);

    let sha1_http_string = hex::encode(Sha1::digest(http_string.as_bytes()));
    let string_to_sign = format!("sha1\n{}\n{}\n", sign_time, sha1_http_string);

    let mut mac2 = HmacSha1::new_from_slice(sign_key.as_bytes())
        .expect("HMAC accepts any key length");
    mac2.update(string_to_sign.as_bytes());
    let signature = hex::encode(mac2.finalize().into_bytes());

    let query_string = format!(
        "q-sign-algorithm=sha1&q-ak={}&q-sign-time={}&q-key-time={}&q-header-list={}&q-url-param-list=&q-signature={}",
        config.cos_secret_id, sign_time, key_time, header_list, signature
    );

    let signed_url = format!("https://{}{}?{}", host, path, query_string);
    let cos_url = format!("https://{}{}", host, path);

    (signed_url, cos_url)
}

/// 服务端直传：把字节流 PUT 到 COS（签名 content-type 必须与请求头一致）
pub async fn put_cos_object(
    config: &Config,
    object_key: &str,
    content_type: &str,
    body: Vec<u8>,
) -> Result<String, AppError> {
    let (signed_url, cos_url) =
        generate_presigned_url(config, object_key, "put", 600, content_type);

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(120))
        .build()
        .map_err(|e| AppError::Internal(format!("构建 HTTP 客户端失败: {}", e)))?;

    let resp = client
        .put(&signed_url)
        .header("content-type", content_type)
        .body(body)
        .send()
        .await
        .map_err(|e| AppError::Internal(format!("上传到 COS 失败: {}", e)))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        return Err(AppError::Internal(format!(
            "上传到 COS 失败: HTTP {} {}",
            status,
            text.chars().take(300).collect::<String>()
        )));
    }

    Ok(cos_url)
}

/// 向 COS 发起 GET 请求，拉取对象字节（变体生成用：直传注册时服务端
/// 需要原图内容做编码）。大小上限由调用方约束。
pub async fn get_cos_object(config: &Config, cos_key: &str) -> Result<Vec<u8>, AppError> {
    let (signed_url, _) = generate_presigned_url(config, cos_key, "get", 300, "");

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(60))
        .build()
        .map_err(|e| AppError::Internal(format!("构建 HTTP 客户端失败: {}", e)))?;

    let resp = client.get(&signed_url).send().await.map_err(|e| {
        AppError::Internal(format!("拉取原图失败: {}", e))
    })?;

    match resp.status() {
        reqwest::StatusCode::NOT_FOUND => Err(AppError::BadRequest(
            "原图对象不存在，无法生成变体".into(),
        )),
        status if !status.is_success() => Err(AppError::Internal(format!(
            "拉取原图失败: HTTP {}",
            status
        ))),
        _ => {
            let bytes = resp
                .bytes()
                .await
                .map_err(|e| AppError::Internal(format!("读取原图内容失败: {}", e)))?;
            Ok(bytes.to_vec())
        }
    }
}

/// 向 COS 发起 HEAD 请求，校验对象存在并返回实际字节大小（权威值）
///
/// 签名只覆盖 host（不发 content-type 头）：COS 对携带 content-type 的
/// HEAD 响应会剥离 Content-Length，导致 size 恒为 0。
pub async fn head_cos_object(config: &Config, cos_key: &str) -> Result<i64, AppError> {
    let (signed_url, _) = generate_presigned_url(config, cos_key, "head", 300, "");

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|e| AppError::Internal(format!("构建 HTTP 客户端失败: {}", e)))?;

    let resp = client.head(&signed_url).send().await.map_err(|e| {
        AppError::Internal(format!("校验图片失败: {}", e))
    })?;

    match resp.status() {
        reqwest::StatusCode::NOT_FOUND => Err(AppError::BadRequest(
            "图片尚未成功上传，请重新上传".into(),
        )),
        status if !status.is_success() => Err(AppError::Internal(format!(
            "校验图片失败: HTTP {}",
            status
        ))),
        _ => {
            // 显式读 Content-Length 头（reqwest 的 content_length() 对 HEAD
            // 可能返回 body 解码长度 0，而非响应头值）
            let size = resp
                .headers()
                .get(reqwest::header::CONTENT_LENGTH)
                .and_then(|v| v.to_str().ok())
                .and_then(|v| v.parse::<i64>().ok())
                .unwrap_or_else(|| resp.content_length().unwrap_or(0) as i64);
            if size == 0 {
                log::warn!(
                    "COS HEAD 成功但 Content-Length 为 0/缺失: headers={:?}",
                    resp.headers()
                );
            }
            Ok(size)
        }
    }
}
