use hmac::{Hmac, Mac};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::config::Config;

type HmacSha256 = Hmac<Sha256>;

/// 派生 token 密钥。
///
/// 优先使用 `CFG_TOKEN_SECRET`；缺失时从共享 `JWT_SECRET` 派生，
/// 保证开发与既有部署无需新增凭证。两者都为空时使用固定开发值并告警。
pub fn derive_secret(config: &Config) -> Vec<u8> {
    if !config.cfg_token_secret.trim().is_empty() {
        return Sha256::digest(config.cfg_token_secret.trim().as_bytes()).to_vec();
    }
    if !config.jwt_secret.is_empty() {
        return Sha256::digest(
            format!("ranxin-cfg-token:{}", config.jwt_secret).as_bytes(),
        )
        .to_vec();
    }
    tracing::warn!("CFG_TOKEN_SECRET 与 JWT_SECRET 均为空，ConfigHub 使用开发派生密钥");
    Sha256::digest(b"ranxin-cfg-token-dev-only").to_vec()
}

/// 确定性派生 token 明文。
///
/// token 只存 SHA-256 哈希；渲染规则集 URL 时用同一 (scope, id, nonce) 重算，
/// 因此无需把明文加密落库。轮换通过更换 nonce 得到新 token。
pub fn derive_token(secret: &[u8], scope_type: &str, scope_id: i64, nonce: i64) -> String {
    let mut mac = HmacSha256::new_from_slice(secret).expect("HMAC 接受任意长度密钥");
    mac.update(format!("{}:{}:{}", scope_type, scope_id, nonce).as_bytes());
    hex::encode(mac.finalize().into_bytes())
}

/// token 查库用的 SHA-256 哈希
pub fn hash_token(token: &str) -> Vec<u8> {
    Sha256::digest(token.as_bytes()).to_vec()
}

/// 生成新的 nonce（轮换时使用）
pub fn new_nonce() -> i64 {
    let bytes = Uuid::new_v4().into_bytes();
    i64::from_le_bytes(bytes[..8].try_into().expect("uuid 字节长度固定"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn derived_token_is_stable_and_keyed() {
        let secret = b"test-secret";
        let a = derive_token(secret, "snippet", 7, 0);
        let b = derive_token(secret, "snippet", 7, 0);
        let c = derive_token(secret, "snippet", 7, 1);
        assert_eq!(a, b);
        assert_ne!(a, c);
        assert_eq!(a.len(), 64);
    }
}
