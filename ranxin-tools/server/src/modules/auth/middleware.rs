use axum::{
    extract::{Request, State},
    http::StatusCode,
    middleware::Next,
    response::Response,
};
use jsonwebtoken::{decode, Algorithm, DecodingKey, Validation};

use crate::AppState;

use super::model::{AuthClaims, CurrentUser};

/// 鉴权策略中间件：按「豁免 → 单独接口 → 应用白名单 → 默认拒绝」判定。
///
/// 判定优先级（从高到低）：
/// 1. **豁免路径**：命中 `config.exempt_paths`（`EXEMPT_PATHS` 配置，默认
///    `/api/health,/api/auth/`）→ 放行，不注入身份。
/// 2. **单独接口鉴权**：请求路径命中 `config.secured_paths`（前缀匹配）→ **强制 JWT**，
///    无有效 token 直接 401。此规则优先级高于应用白名单。
/// 3. **应用鉴权白名单**：`config.app_name` 命中 `config.public_apps` → 放行，身份降级为
///    `CurrentUser::Public`（或有效 token 时的 `CurrentUser::User`）。
/// 4. **默认**：以上均未命中 → 强制 JWT，无有效 token 返回 401。
///
/// `tools` 已默认加入 `PUBLIC_APPS` 白名单，使工具子系统默认公开、数据归公共用户；
/// 如需对某个接口单独收紧，将路径前缀加入 `SECURED_PATHS` 即可。
///
/// 本中间件仅作用于 ranxin-tools 自身，不影响 control / ranxin-data 等子系统独立鉴权。
pub async fn require_auth(
    state: State<AppState>,
    mut req: Request,
    next: Next,
) -> Result<Response, StatusCode> {
    let path = req.uri().path();

    // 1. 豁免路径（EXEMPT_PATHS 配置）：health / auth 等，不注入身份
    if path_matches(path, &state.config.exempt_paths) {
        return Ok(next.run(req).await);
    }

    // 解析当前用户身份。
    // - 有效 token → User(Some)：已登录
    // - 缺失/无效 token → None：未登录
    let current_user = resolve_current_user(&state, &req);

    // 2. 单独接口鉴权：命中 secured_paths 必须携带有效 JWT
    if path_matches(path, &state.config.secured_paths) && current_user.is_none() {
        return Err(StatusCode::UNAUTHORIZED);
    }

    // 3. 应用鉴权白名单：当前应用在白名单 → 放行（可带身份或降级为 Public）
    let app_public = state
        .config
        .public_apps
        .iter()
        .any(|app| app == &state.config.app_name);
    if app_public {
        req.extensions_mut()
            .insert(current_user.unwrap_or(CurrentUser::Public));
        return Ok(next.run(req).await);
    }

    // 4. 默认策略：非白名单应用，必须鉴权
    req.extensions_mut()
        .insert(current_user.ok_or(StatusCode::UNAUTHORIZED)?);
    Ok(next.run(req).await)
}

/// 路径匹配：判断请求路径是否命中规则列表。
///
/// 匹配语义（避免 `starts_with` 误伤边界，如 `/api/players` 误匹配 `/api/playersxxx`）：
/// - 规则以 `/` 结尾 → 前缀匹配（如 `/api/auth/` 匹配其下所有子路径）
/// - 规则以 `*` 结尾 → 前缀匹配（去 `*` 后前缀比对，如 `/api/auth/*`）
/// - 其他 → 精确匹配（如 `/api/health`）
fn path_matches(path: &str, rules: &[String]) -> bool {
    rules.iter().any(|rule| {
        if let Some(prefix) = rule.strip_suffix('/') {
            path.starts_with(prefix)
        } else if let Some(prefix) = rule.strip_suffix('*') {
            path.starts_with(prefix)
        } else {
            path == rule
        }
    })
}

/// 从请求中解析当前用户身份。
///
/// 返回 `Some(CurrentUser::User)` 携带有效 JWT；缺失或校验失败返回 `None`（未登录）。
fn resolve_current_user(state: &AppState, req: &Request) -> Option<CurrentUser> {
    // jwt_secret 为空时跳过校验（开发模式）
    if state.config.jwt_secret.is_empty() {
        return None;
    }

    // 优先从 Authorization: Bearer 提取 token
    let token = req
        .headers()
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer "))
        .map(|s| s.to_string())
        // 回退从 Cookie auth_token 提取
        .or_else(|| {
            req.headers()
                .get("cookie")
                .and_then(|v| v.to_str().ok())
                .and_then(|cookie_header| {
                    cookie_header
                        .split(';')
                        .map(|s| s.trim())
                        .find_map(|part| part.strip_prefix("auth_token=").map(|s| s.to_string()))
                })
        });

    let token = token?;

    // 验证 JWT，成功返回真实用户身份
    decode::<AuthClaims>(
        &token,
        &DecodingKey::from_secret(state.config.jwt_secret.as_bytes()),
        &Validation::new(Algorithm::HS256),
    )
    .ok()
    .map(|data| {
        let claims = data.claims;
        CurrentUser::User {
            user_id: claims.user_id,
            username: claims.sub,
            role: claims.role,
        }
    })
}