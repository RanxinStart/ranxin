use std::sync::Arc;

use axum::{
    body::Bytes,
    extract::{Path, State},
    http::{header, HeaderMap, HeaderValue},
    response::{IntoResponse, Response},
    Json,
};
use serde_json::{json, Map, Value};

use super::sign::Verifier;
use crate::client::BackendClient;
use crate::error::{Error, Result};

/// 能力清单。第三项标记是否为写操作，写操作要求签名者具备写权限。
const CAPABILITIES: [(&str, &str, bool); 14] = [
    ("create_document", "创建博客文档，slug 由后端按分类与标题生成", true),
    ("list_documents", "列出文档摘要，可按分类、状态过滤或关键词搜索", false),
    ("search_documents", "按关键词搜索文档，返回标题、slug 与摘要", false),
    ("read_document", "读取单篇文档的完整 Markdown 正文", false),
    ("update_document", "更新文档指定字段，未传字段保持不变，版本自增", true),
    ("delete_document", "软删除文档，进入回收站", true),
    ("restore_document", "从回收站还原文档", true),
    ("rollback_document", "把文档回滚到指定历史版本", true),
    ("list_document_versions", "列出文档的历史版本", false),
    ("create_photo_upload", "颁发 COS 预签名上传 URL，供客户端直传图片", true),
    ("register_photo_diary", "把已直传到 COS 的图片注册为照片日记", true),
    ("list_photo_diaries", "列出照片日记，默认仅上架记录", false),
    ("update_photo_diary", "更新照片日记的文案与状态", true),
    ("delete_photo_diary", "软删除照片日记，COS 对象保留", true),
];

#[derive(Clone)]
pub struct CapabilityState {
    pub verifier: Option<Arc<Verifier>>,
    pub client: BackendClient,
    pub http: reqwest::Client,
}

pub async fn index() -> Json<Value> {
    Json(json!({
        "version": "v1",
        "targets": ["doc", "photo"],
        "capabilities": CAPABILITIES
            .iter()
            .map(|(name, description, write)| json!({
                "name": name,
                "description": description,
                "write": write,
                "method": "POST",
                "path": format!("/api/capability/{name}"),
                "headers": ["x-rx-principal", "x-rx-canon", "x-rx-sig"],
            }))
            .collect::<Vec<_>>(),
    }))
}

pub async fn call(
    State(state): State<CapabilityState>,
    Path(name): Path<String>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Response> {
    if !CAPABILITIES.iter().any(|(known, ..)| *known == name) {
        return Err(Error::unknown());
    }
    let principal = header(&headers, "x-rx-principal")?;
    let canon = header(&headers, "x-rx-canon")?;
    let signature = header(&headers, "x-rx-sig")?;
    let verifier = state
        .verifier
        .clone()
        .ok_or_else(|| Error::unavailable("服务端未配置签名者"))?;
    let path = format!("/api/capability/{name}");
    let caller = verifier.verify(&principal, "POST", &path, &body, &canon, &signature)?;
    tracing::info!(
        principal = %caller.name,
        user_id = caller.user_id,
        capability = %name,
        "capability call"
    );
    let http = state.http.clone();
    let who = caller.name.clone();
    let toucher = verifier.clone();
    tokio::spawn(async move { toucher.touch(&http, &who).await });

    let write = CAPABILITIES
        .iter()
        .find(|(known, ..)| *known == name)
        .map(|(_, _, write)| *write)
        .unwrap_or(false);
    if write && !caller.can_write {
        return Err(Error::write_required());
    }

    let input: Value = if body.is_empty() {
        Value::Object(Map::new())
    } else {
        serde_json::from_slice(&body).map_err(|_| Error::bad("请求体不是有效 JSON"))?
    };
    dispatch(&state.client, &name, &input).await
}

async fn dispatch(client: &BackendClient, name: &str, input: &Value) -> Result<Response> {
    let value = match name {
        // ── 文档 ──────────────────────────────────────────────────────────
        "create_document" => {
            let title = required(input, "title")?;
            let category = required(input, "category")?;
            let content = required(input, "content")?;
            let status = optional(input, "status");
            let mut payload = json!({
                "title": title,
                "category": category,
                "content": content,
                "status": if status.is_empty() { "draft".to_string() } else { status },
            });
            let summary = optional(input, "summary");
            if !summary.trim().is_empty() {
                payload["summary"] = Value::String(summary);
            }
            if let Some(tags) = input.get("tags").filter(|v| v.is_array()) {
                payload["tags"] = tags.clone();
            } else {
                payload["tags"] = json!([]);
            }
            client.post("/api/docs", payload).await
        }
        "list_documents" => {
            let mut query = Vec::new();
            for key in ["category", "status", "q"] {
                let value = optional(input, key);
                if !value.is_empty() {
                    query.push((key.to_string(), value));
                }
            }
            client.get("/api/docs", query).await
        }
        "search_documents" => {
            let query = required(input, "query")?;
            client
                .get("/api/docs", vec![("q".to_string(), query)])
                .await
        }
        "read_document" => {
            let slug = slug_of(input)?;
            client.get(&format!("/api/docs/{slug}"), vec![]).await
        }
        "update_document" => {
            let slug = slug_of(input)?;
            let mut payload = Map::new();
            for key in ["content", "title", "status", "summary"] {
                if let Some(value) = input.get(key).and_then(|v| v.as_str()) {
                    if !value.is_empty() {
                        payload.insert(key.to_string(), Value::String(value.to_string()));
                    }
                }
            }
            if let Some(tags) = input.get("tags").filter(|v| v.is_array()) {
                payload.insert("tags".to_string(), tags.clone());
            }
            if payload.is_empty() {
                return Err(Error::bad(
                    "未提供任何要更新的字段：content/title/tags/status/summary",
                ));
            }
            client
                .put(&format!("/api/docs/{slug}"), Value::Object(payload))
                .await
        }
        "delete_document" => {
            let slug = slug_of(input)?;
            client.delete(&format!("/api/docs/{slug}"), vec![]).await
        }
        "restore_document" => {
            let slug = slug_of(input)?;
            client
                .put(&format!("/api/docs/{slug}/restore"), Value::Null)
                .await
        }
        "rollback_document" => {
            let slug = slug_of(input)?;
            let target = input
                .get("target_version")
                .and_then(|v| v.as_i64())
                .ok_or_else(|| Error::bad("缺少 target_version"))?;
            client
                .post(
                    &format!("/api/docs/{slug}/rollback"),
                    json!({ "target_version": target }),
                )
                .await
        }
        "list_document_versions" => {
            let slug = slug_of(input)?;
            client
                .get(&format!("/api/docs/{slug}/versions"), vec![])
                .await
        }
        // ── 照片日记 ──────────────────────────────────────────────────────
        "create_photo_upload" => {
            let filename = required(input, "filename")?;
            let content_type = required(input, "content_type")?;
            client
                .post(
                    "/api/photos/upload-url",
                    json!({ "filename": filename, "content_type": content_type }),
                )
                .await
        }
        "register_photo_diary" => {
            let cos_key = required(input, "cos_key")?;
            let filename = required(input, "filename")?;
            let mut payload = json!({ "cos_key": cos_key.trim(), "filename": filename });
            for key in ["title", "description", "diary_date"] {
                let value = optional(input, key);
                if !value.trim().is_empty() {
                    payload[key] = Value::String(value.trim().to_string());
                }
            }
            for key in ["width", "height"] {
                if let Some(value) = input.get(key).and_then(|v| v.as_i64()) {
                    if value > 0 {
                        payload[key] = Value::from(value);
                    }
                }
            }
            client.post("/api/photos", payload).await
        }
        "list_photo_diaries" => {
            let hidden = input
                .get("include_hidden")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let path = if hidden { "/api/photos?all=true" } else { "/api/photos" };
            client.get(path, vec![]).await
        }
        "update_photo_diary" => {
            let id = id_of(input)?;
            let mut payload = Map::new();
            for key in ["title", "description", "diary_date", "status"] {
                if let Some(value) = input.get(key).and_then(|v| v.as_str()) {
                    if !value.is_empty() {
                        payload.insert(key.to_string(), Value::String(value.to_string()));
                    }
                }
            }
            if let Some(value) = input.get("sort_order").and_then(|v| v.as_i64()) {
                payload.insert("sort_order".to_string(), Value::from(value));
            }
            if payload.is_empty() {
                return Err(Error::bad(
                    "未提供任何要更新的字段：title/description/diary_date/sort_order/status",
                ));
            }
            client
                .put(&format!("/api/photos/{id}"), Value::Object(payload))
                .await
        }
        "delete_photo_diary" => {
            let id = id_of(input)?;
            client.delete(&format!("/api/photos/{id}"), vec![]).await
        }
        _ => return Err(Error::unknown()),
    };
    // 后端返回业务错误时，HTTP 能力接口用 502 表达「下游拒绝」，错误正文原样带上
    value.map(|v| ([(header::CACHE_CONTROL, "no-store")], Json(v)).into_response()).map_err(|e| Error(axum::http::StatusCode::BAD_GATEWAY, e))
}

fn header(headers: &HeaderMap, name: &str) -> Result<String> {
    headers
        .get(name)
        .and_then(|value| value.to_str().ok())
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .ok_or_else(|| Error(axum::http::StatusCode::UNAUTHORIZED, format!("缺少请求头 {name}")))
}

fn required(input: &Value, key: &str) -> Result<String> {
    input
        .get(key)
        .and_then(|v| v.as_str())
        .map(|v| v.to_string())
        .filter(|v| !v.trim().is_empty())
        .ok_or_else(|| Error::bad(format!("缺少字段 {key}")))
}

fn optional(input: &Value, key: &str) -> String {
    input
        .get(key)
        .and_then(|v| v.as_str())
        .unwrap_or_default()
        .to_string()
}

/// slug 可能包含中文与 `/`（后端按分类/标题生成），只挡会改变 URL 语义的字符。
fn slug_of(input: &Value) -> Result<String> {
    let slug = required(input, "slug")?;
    if slug.len() > 200
        || slug.contains('?')
        || slug.contains('#')
        || slug.contains('\\')
        || slug.chars().any(char::is_whitespace)
    {
        return Err(Error::bad("slug 含非法字符"));
    }
    Ok(slug)
}

fn id_of(input: &Value) -> Result<i64> {
    input
        .get("id")
        .and_then(|v| v.as_i64())
        .filter(|v| *v > 0)
        .ok_or_else(|| Error::bad("缺少正整数 id"))
}

#[allow(dead_code)]
fn set_cache(response: &mut Response) {
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
}
