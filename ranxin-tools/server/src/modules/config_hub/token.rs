use aes_gcm::aead::{Aead, KeyInit, OsRng, rand_core::RngCore};
use aes_gcm::{Aes256Gcm, Nonce};
use base64::Engine as _;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use sha2::{Digest, Sha256};

use crate::config::Config;

const TOKEN_BYTES: usize = 32;
const NONCE_BYTES: usize = 12;
const KEY_DOMAIN: &str = "ranxin-cfg-token-v2:";

/// Token 明文：32 字节 CSPRNG 的 base64url（无 padding），共 43 个字符。
pub fn generate_token() -> String {
    let mut bytes = [0u8; TOKEN_BYTES];
    let mut rng = OsRng;
    rng.fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

/// 查找索引使用 SHA-256 哈希，数据库不保存明文。
pub fn hash_token(token: &str) -> Vec<u8> {
    Sha256::digest(token.as_bytes()).to_vec()
}

/// 从 JWT_SECRET 派生 AES-256-GCM 密钥，不新增独立环境变量。
pub fn derive_key(config: &Config) -> [u8; 32] {
    if config.jwt_secret.is_empty() {
        tracing::warn!(
            "JWT_SECRET 为空，ConfigHub token 使用开发派生密钥；生产环境必须配置 JWT_SECRET"
        );
    }
    derive_key_from_secret(&config.jwt_secret)
}

pub fn derive_key_from_secret(secret: &str) -> [u8; 32] {
    let mut hasher = Sha256::new();
    hasher.update(KEY_DOMAIN.as_bytes());
    hasher.update(secret.as_bytes());
    hasher.finalize().into()
}

/// 密文格式：12 字节 nonce || AES-256-GCM 密文，供管理端按需解密复制链接。
pub fn encrypt_token(key: &[u8; 32], token: &str) -> Result<Vec<u8>, String> {
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|err| err.to_string())?;
    let mut nonce_bytes = [0u8; NONCE_BYTES];
    let mut rng = OsRng;
    rng.fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ciphertext = cipher
        .encrypt(nonce, token.as_bytes())
        .map_err(|err| format!("token 加密失败: {err}"))?;
    let mut blob = Vec::with_capacity(NONCE_BYTES + ciphertext.len());
    blob.extend_from_slice(&nonce_bytes);
    blob.extend_from_slice(&ciphertext);
    Ok(blob)
}

pub fn decrypt_token(key: &[u8; 32], blob: &[u8]) -> Option<String> {
    if blob.len() <= NONCE_BYTES {
        return None;
    }
    let cipher = Aes256Gcm::new_from_slice(key).ok()?;
    let (nonce_bytes, ciphertext) = blob.split_at(NONCE_BYTES);
    let nonce = Nonce::from_slice(nonce_bytes);
    let plaintext = cipher.decrypt(nonce, ciphertext).ok()?;
    String::from_utf8(plaintext).ok()
}

/// 公开输出地址：{CFG_BASE_URL}/cfg/{token}.{extension}
pub fn public_url(config: &Config, token: &str, extension: &str) -> String {
    format!("{}/cfg/{}.{}", config.cfg_base_url, token, extension)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn token_is_32_bytes_base64url() {
        let token = generate_token();
        assert_eq!(token.len(), 43);
        let decoded = URL_SAFE_NO_PAD.decode(&token).unwrap();
        assert_eq!(decoded.len(), 32);
        assert!(!token.contains('='));
    }

    #[test]
    fn hash_is_stable_and_differs() {
        assert_eq!(hash_token("abc"), hash_token("abc"));
        assert_ne!(hash_token("abc"), hash_token("abd"));
        assert_eq!(hash_token("abc").len(), 32);
    }

    #[test]
    fn encrypt_roundtrip_and_nonce_changes() {
        let key = derive_key_from_secret("test-secret");
        let token = generate_token();
        let first = encrypt_token(&key, &token).unwrap();
        let second = encrypt_token(&key, &token).unwrap();
        assert_ne!(first, second, "同一明文应因随机 nonce 产生不同密文");
        assert_eq!(decrypt_token(&key, &first).as_deref(), Some(token.as_str()));
    }

    #[test]
    fn decrypt_rejects_bad_ciphertext() {
        let key = derive_key_from_secret("test-secret");
        assert!(decrypt_token(&key, &[0u8; 12]).is_none());
        assert!(decrypt_token(&key, &[1u8; 20]).is_none());
    }
}
