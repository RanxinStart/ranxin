use hmac::{Hmac, Mac};
use sha1::{Digest, Sha1};
use chrono::Utc;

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
    let default_host = format!("{}.cos.{}.myqcloud.com", bucket, region);
    let host = match custom_domain {
        Some(d) => {
            // 容错：用户可能在 env 里写了带 scheme 的值
            d.trim_start_matches("https://")
                .trim_start_matches("http://")
                .trim_end_matches('/')
                .to_string()
        }
        None => default_host,
    };

    let path = if object_key.starts_with('/') {
        object_key.to_string()
    } else {
        format!("/{}", object_key)
    };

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
