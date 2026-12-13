use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use base64::{engine::general_purpose, Engine};
use rand::RngCore;

use crate::error::{AppError, AppResult};

/// AES-256-GCM 加密
///
/// 用于 admin_db_assets.db_password 字段加密存储。
/// 密钥由 .env 的 DB_ADMIN_AES_KEY 注入（base64 编码的 32 字节）。
/// 每次加密生成随机 12 字节 Nonce，密文格式：base64(nonce + ciphertext)
pub fn encrypt(plaintext: &str, key_b64: &str) -> AppResult<String> {
    let key_bytes = general_purpose::STANDARD
        .decode(key_b64)
        .map_err(|e| AppError::Crypto(format!("invalid base64 key: {}", e)))?;
    if key_bytes.len() != 32 {
        return Err(AppError::Crypto(format!(
            "AES key must be 32 bytes, got {}",
            key_bytes.len()
        )));
    }
    let cipher = Aes256Gcm::new_from_slice(&key_bytes)
        .map_err(|e| AppError::Crypto(format!("AES init failed: {}", e)))?;

    let mut nonce_bytes = [0u8; 12];
    rand::thread_rng().fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);

    let ciphertext = cipher
        .encrypt(nonce, plaintext.as_bytes())
        .map_err(|e| AppError::Crypto(format!("AES encrypt failed: {}", e)))?;

    let mut combined = Vec::with_capacity(12 + ciphertext.len());
    combined.extend_from_slice(&nonce_bytes);
    combined.extend_from_slice(&ciphertext);
    Ok(general_purpose::STANDARD.encode(combined))
}

/// AES-256-GCM 解密
pub fn decrypt(ciphertext_b64: &str, key_b64: &str) -> AppResult<String> {
    let key_bytes = general_purpose::STANDARD
        .decode(key_b64)
        .map_err(|e| AppError::Crypto(format!("invalid base64 key: {}", e)))?;
    if key_bytes.len() != 32 {
        return Err(AppError::Crypto(format!(
            "AES key must be 32 bytes, got {}",
            key_bytes.len()
        )));
    }
    let combined = general_purpose::STANDARD
        .decode(ciphertext_b64)
        .map_err(|e| AppError::Crypto(format!("invalid base64 ciphertext: {}", e)))?;
    if combined.len() < 13 {
        return Err(AppError::Crypto("ciphertext too short".into()));
    }
    let (nonce_bytes, ciphertext) = combined.split_at(12);
    let cipher = Aes256Gcm::new_from_slice(&key_bytes)
        .map_err(|e| AppError::Crypto(format!("AES init failed: {}", e)))?;
    let nonce = Nonce::from_slice(nonce_bytes);
    let plaintext = cipher
        .decrypt(nonce, ciphertext)
        .map_err(|e| AppError::Crypto(format!("AES decrypt failed: {}", e)))?;
    String::from_utf8(plaintext).map_err(|e| AppError::Crypto(format!("utf8 error: {}", e)))
}
