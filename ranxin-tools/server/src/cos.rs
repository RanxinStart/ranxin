use hmac::{Hmac, Mac};
use sha1::{Digest, Sha1};
use chrono::Utc;

type HmacSha1 = Hmac<Sha1>;

pub fn generate_presigned_url(
    secret_id: &str,
    secret_key: &str,
    bucket: &str,
    region: &str,
    object_key: &str,
    method: &str,
    duration_secs: i64,
) -> (String, String) {
    let host = format!("{}.cos.{}.myqcloud.com", bucket, region);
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
    let http_headers = format!("host={}\n", host);
    let http_string = format!("{}\n{}\n{}\n{}\n", method, path, http_parameters, http_headers);

    let sha1_http_string = hex::encode(Sha1::digest(http_string.as_bytes()));
    let string_to_sign = format!("sha1\n{}\n{}\n", sign_time, sha1_http_string);

    let mut mac2 = HmacSha1::new_from_slice(sign_key.as_bytes()).unwrap();
    mac2.update(string_to_sign.as_bytes());
    let signature = hex::encode(mac2.finalize().into_bytes());

    let query_string = format!(
        "q-sign-algorithm=sha1&q-ak={}&q-sign-time={}&q-key-time={}&q-header-list=host&q-url-param-list=&q-signature={}",
        secret_id, sign_time, key_time, signature
    );

    let upload_url = format!("https://{}{}?{}", host, path, query_string);
    let cos_url = format!("https://{}{}", host, path);

    (upload_url, cos_url)
}
