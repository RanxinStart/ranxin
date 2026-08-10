use chrono::{Duration, Utc};
use jsonwebtoken::{decode, encode, Algorithm, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};

/// JWT Claims 结构体，兼容 ranxin-control 统一签发的格式。
///
/// 统一 claims：`{ sub, user_id, role, jti, exp, iss }`。
/// 非关键字段使用 `#[serde(default)]`，以便兼容旧格式 token 或本服务自签发的简化 token。
#[derive(Debug, Serialize, Deserialize)]
pub struct Claims {
    /// 用户名
    pub sub: String,
    /// 真实用户 ID（control 统一签发；本服务自签发时填 0）
    #[serde(default)]
    pub user_id: i32,
    /// 角色：super_admin / admin / viewer
    pub role: String,
    /// JWT 唯一标识
    #[serde(default)]
    pub jti: String,
    /// 过期时间戳
    pub exp: usize,
    /// 签发者
    #[serde(default)]
    pub iss: String,
}

pub fn create_token(username: &str, role: &str, secret: &str, expiry_hours: i64) -> String {
    let exp = (Utc::now() + Duration::hours(expiry_hours)).timestamp() as usize;
    let claims = Claims {
        sub: username.to_string(),
        user_id: 0,
        role: role.to_string(),
        jti: String::new(),
        exp,
        iss: String::new(),
    };
    encode(
        &Header::default(),
        &claims,
        &EncodingKey::from_secret(secret.as_bytes()),
    )
    .expect("JWT encode failed")
}

pub fn validate_token(token: &str, secret: &str) -> Result<Claims, jsonwebtoken::errors::Error> {
    // 仅强制校验 exp（默认 required_spec_claims = {"exp"}），iss 不做强制校验，
    // 业务字段（user_id/role/jti/iss）通过 serde(default) 容错。
    let mut validation = Validation::new(Algorithm::HS256);
    validation.required_spec_claims.clear();
    validation.validate_exp = true;
    let token_data = decode::<Claims>(
        token,
        &DecodingKey::from_secret(secret.as_bytes()),
        &validation,
    )?;
    Ok(token_data.claims)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SECRET: &str = "test-secret-key";

    #[test]
    fn test_create_and_validate_token() {
        let token = create_token("admin", "admin", SECRET, 24);
        let claims = validate_token(&token, SECRET).expect("token should be valid");

        assert_eq!(claims.sub, "admin");
        assert_eq!(claims.role, "admin");
        assert!(claims.exp > 0);
    }

    #[test]
    fn test_validate_token_wrong_secret() {
        let token = create_token("admin", "admin", SECRET, 24);
        let result = validate_token(&token, "wrong-secret");

        assert!(result.is_err());
    }

    #[test]
    fn test_validate_token_invalid_string() {
        let result = validate_token("not-a-valid-token", SECRET);
        assert!(result.is_err());
    }

    #[test]
    fn test_token_contains_correct_claims() {
        let token = create_token("user1", "editor", SECRET, 48);
        let claims = validate_token(&token, SECRET).expect("valid");

        assert_eq!(claims.sub, "user1");
        assert_eq!(claims.role, "editor");
    }
}
