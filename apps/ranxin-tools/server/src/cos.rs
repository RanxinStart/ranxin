use hmac::{Hmac, Mac};
use sha1::{Digest, Sha1};
use chrono::Utc;

use crate::{error::AppError, AppState};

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
///
/// 与 `generate_presigned_url` 返回的 cos_url 逻辑保持一致（SSOT：共用 host/路径解析）。
pub fn public_url(
    bucket: &str,
    region: &str,
    object_key: &str,
    custom_domain: Option<&str>,
) -> String {
    let host = resolve_host(bucket, region, custom_domain);
    format!("https://{}{}", host, normalize_key_path(object_key))
}

/// 可推导公网 URL 的记录：`cos_key` 是唯一事实，`cos_url` 只是派生展示值
pub trait CosObjectUrl {
    fn cos_key(&self) -> &str;
    fn cos_url_mut(&mut self) -> &mut String;
}

impl crate::AppState {
    /// 由 object key + 当前配置推导公网访问 URL
    ///
    /// URL 中的域名只来自配置（COS_CUSTOM_DOMAIN / bucket+region），
    /// 绝不从数据库或客户端取值，避免域名/证书变更后历史数据漂移。
    pub fn cos_object_url(&self, object_key: &str) -> String {
        public_url(
            &self.config.cos_bucket,
            &self.config.cos_region,
            object_key,
            self.config.cos_custom_domain.as_deref(),
        )
    }

    /// 用当前配置覆盖单条记录中的 cos_url
    pub fn apply_cos_url<T: CosObjectUrl>(&self, item: &mut T) {
        let url = self.cos_object_url(item.cos_key());
        *item.cos_url_mut() = url;
    }

    /// 批量覆盖记录中的 cos_url
    pub fn apply_cos_urls<T: CosObjectUrl>(&self, items: &mut [T]) {
        for item in items {
            self.apply_cos_url(item);
        }
    }
}

/// 生成腾讯云 COS 预签名 URL
///
/// 当配置了自定义域名时，上传 URL 和访问 URL 都会统一走自定义域名，
/// 签名串中的 host 也会同步使用该域名，保证请求 host 与签名 host 一致。
pub fn generate_presigned_url(
    secret_id: &str,
    secret_key: &str,
    bucket: &str,
    region: &str,
    object_key: &str,
    method: &str,
    duration_secs: i64,
    content_type: &str,
    custom_domain: Option<&str>,
) -> (String, String) {
    let host = resolve_host(bucket, region, custom_domain);
    let path = normalize_key_path(object_key);

    let method = method.to_lowercase();
    let start_timestamp = Utc::now().timestamp();
    let end_timestamp = start_timestamp + duration_secs;
    let sign_time = format!("{};{}", start_timestamp, end_timestamp);
    let key_time = sign_time.clone();

    let mut mac = HmacSha1::new_from_slice(secret_key.as_bytes()).unwrap();
    mac.update(key_time.as_bytes());
    let sign_key = hex::encode(mac.finalize().into_bytes());

    let http_parameters = "";
    // COS 签名要求：header 用 & 分隔，value 需 URL 编码，key 按字典序排列
    let http_headers = format!(
        "content-type={}&host={}",
        urlencode(content_type),
        urlencode(&host)
    );
    let http_string = format!("{}\n{}\n{}\n{}\n", method, path, http_parameters, http_headers);

    let sha1_http_string = hex::encode(Sha1::digest(http_string.as_bytes()));
    let string_to_sign = format!("sha1\n{}\n{}\n", sign_time, sha1_http_string);

    let mut mac2 = HmacSha1::new_from_slice(sign_key.as_bytes()).unwrap();
    mac2.update(string_to_sign.as_bytes());
    let signature = hex::encode(mac2.finalize().into_bytes());

    let query_string = format!(
        "q-sign-algorithm=sha1&q-ak={}&q-sign-time={}&q-key-time={}&q-header-list=content-type;host&q-url-param-list=&q-signature={}",
        secret_id, sign_time, key_time, signature
    );

    let upload_url = format!("https://{}{}?{}", host, path, query_string);
    let cos_url = format!("https://{}{}", host, path);

    (upload_url, cos_url)
}

/// 向 COS 发起 HEAD 请求，校验对象存在并返回实际字节大小（权威值）
///
/// 使用与签名一致的 content-type 请求头（COS 签名要求 q-header-list 内
/// 的 header 必须与签名值匹配）。对象不存在返回 BadRequest。
/// 由上传确认类端点共用（uploads/confirm、gilbert-images 注册）。
pub async fn head_cos_object(state: &AppState, cos_key: &str) -> Result<i64, AppError> {
    // 生成 HEAD 预签名 URL（300s 有效，够一次校验）
    let (signed_url, _) = generate_presigned_url(
        &state.config.cos_secret_id,
        &state.config.cos_secret_key,
        &state.config.cos_bucket,
        &state.config.cos_region,
        cos_key,
        "head",
        300,
        "application/octet-stream",
        state.config.cos_custom_domain.as_deref(),
    );

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|e| AppError::Internal(format!("构建 HTTP 客户端失败: {}", e)))?;

    let resp = client
        .head(&signed_url)
        .header("content-type", "application/octet-stream")
        .send()
        .await
        .map_err(|e| AppError::Internal(format!("校验图片失败: {}", e)))?;

    match resp.status() {
        reqwest::StatusCode::NOT_FOUND => Err(AppError::BadRequest(
            "图片尚未成功上传，请重新上传".into(),
        )),
        status if !status.is_success() => Err(AppError::Internal(format!(
            "校验图片失败: HTTP {}",
            status
        ))),
        _ => Ok(resp.content_length().unwrap_or(0) as i64),
    }
}
