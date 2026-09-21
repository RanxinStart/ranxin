//! AES-256-GCM 加解密工具（API Key 可逆存储）
//!
//! 密钥来自环境变量 `CONTROL_AES_KEY`（base64 编码的 32 字节密钥，
//! 由部署人生成并离线持有，不入库不入 git——与 `DB_ADMIN_AES_KEY` 同模式）。
//!
//! 存储格式：`base64(nonce[12] || ciphertext+tag)`，每次加密随机 nonce。

use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce};
use base64::Engine;
use uuid::Uuid;

use crate::error::AppError;

/// 加密明文，返回 base64(nonce || ciphertext+tag)
pub fn encrypt(aes_key: &[u8; 32], plaintext: &str) -> Result<String, AppError> {
    let cipher = Aes256Gcm::new_from_slice(aes_key)
        .map_err(|e| AppError::Internal(format!("AES 初始化失败: {}", e)))?;
    // GCM nonce 为 96bit：取 UUID v4 前 12 字节（随机性足够，避免引入额外随机源）
    let uuid_bytes = Uuid::new_v4().as_bytes();
    let mut nonce_bytes = [0u8; 12];
    nonce_bytes.copy_from_slice(&uuid_bytes[..12]);
    let nonce = Nonce::from_slice(&nonce_bytes);

    let ct = cipher
        .encrypt(nonce, Payload { msg: plaintext.as_bytes(), aad: b"ranxin-api-key" })
        .map_err(|e| AppError::Internal(format!("AES 加密失败: {}", e)))?;

    let mut buf = Vec::with_capacity(12 + ct.len());
    buf.extend_from_slice(&nonce_bytes);
    buf.extend_from_slice(&ct);
    Ok(base64::engine::general_purpose::STANDARD.encode(buf))
}

/// 解密 base64(nonce || ciphertext+tag)，密钥错误/数据损坏返回错误
pub fn decrypt(aes_key: &[u8; 32], encoded: &str) -> Result<String, AppError> {
    let buf = base64::engine::general_purpose::STANDARD
        .decode(encoded.trim())
        .map_err(|e| AppError::Internal(format!("API Key 密文 base64 解码失败: {}", e)))?;
    if buf.len() < 12 + 16 {
        return Err(AppError::Internal("API Key 密文长度非法".into()));
    }
    let (nonce_bytes, ct) = buf.split_at(12);
    let cipher = Aes256Gcm::new_from_slice(aes_key)
        .map_err(|e| AppError::Internal(format!("AES 初始化失败: {}", e)))?;
    let pt = cipher
        .decrypt(Nonce::from_slice(nonce_bytes), Payload { msg: ct, aad: b"ranxin-api-key" })
        .map_err(|_| AppError::Internal("API Key 解密失败（密钥不匹配或数据损坏）".into()))?;
    String::from_utf8(pt).map_err(|e| AppError::Internal(format!("API Key 明文 UTF-8 非法: {}", e)))
}

/// 从环境变量解析 base64 编码的 32 字节 AES 密钥；未配置返回 None
pub fn parse_aes_key(raw: Option<String>) -> Result<Option<[u8; 32]>, String> {
    let Some(raw) = raw else { return Ok(None) };
    let raw = raw.trim();
    if raw.is_empty() {
        return Ok(None);
    }
    let decoded = base64::engine::general_purpose::STANDARD
        .decode(raw)
        .map_err(|e| format!("CONTROL_AES_KEY base64 解码失败: {}", e))?;
    let key: [u8; 32] = decoded
        .try_into()
        .map_err(|v: Vec<u8>| format!("CONTROL_AES_KEY 必须是 32 字节，实际 {} 字节", v.len()))?;
    Ok(Some(key))
}
