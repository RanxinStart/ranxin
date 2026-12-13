use crate::{config::Config, error::AppError};
use serde_json::{json, Value};
use std::{future::Future, pin::Pin, time::Duration};

const FACT_PROMPT: &str = r#"You are a Personal Information Organizer, specialized in accurately storing facts, user memories, and preferences. Your primary role is to extract relevant pieces of information from conversations and organize them into distinct, manageable facts.

Types of Information to Remember:
1. Personal Preferences: likes, dislikes, specific preferences
2. Important Personal Details: names, relationships, important dates
3. Plans and Intentions: upcoming events, trips, goals
4. Activity and Service Preferences: dining, travel, hobbies
5. Health and Wellness: dietary restrictions, fitness routines
6. Professional Details: job titles, work habits, career goals
7. Miscellaneous: favorite books, movies, brands

Input: Hi.
Output: {"facts" : []}

Input: There are branches in trees.
Output: {"facts" : []}

Input: Hi, my name is John. I am a software engineer.
Output: {"facts" : ["Name is John", "Is a Software engineer"]}

Input: Me favourite movies are Inception and Interstellar.
Output: {"facts" : ["Favourite movies are Inception and Interstellar"]}

Input: 昨天我和李明在深圳吃了一顿很棒的川菜。
Output: {"facts" : ["和李明在深圳吃了一顿川菜"]}

Return the facts in a json format as shown above.

Rules:
- Today's date is {date}.
- Detect the language of input and record facts in the same language.
- If no relevant facts, return {"facts" : []}.
- Only extract from user/assistant messages, not system messages.
- Return valid JSON only.
"#;

pub trait FactExtractor: Send + Sync {
    fn extract(&self, content: String) -> Pin<Box<dyn Future<Output = Vec<String>> + Send + '_>>;
}
pub struct MinimaxClient {
    client: reqwest::Client,
    url: String,
    key: String,
}
impl MinimaxClient {
    pub fn new(config: &Config) -> Result<Self, AppError> {
        Ok(Self {
            client: reqwest::Client::builder()
                .timeout(Duration::from_secs(30))
                .build()
                .map_err(|_| AppError::internal())?,
            url: format!("{}/v1/messages", config.llm_url.trim_end_matches('/')),
            key: config.llm_key.clone(),
        })
    }
    async fn request(&self, content: &str) -> Result<Vec<String>, ()> {
        if self.key.is_empty() || content.trim().is_empty() {
            return Ok(vec![]);
        }
        let system =
            FACT_PROMPT.replace("{date}", &chrono::Utc::now().format("%Y-%m-%d").to_string());
        let response = self.client.post(&self.url).header("x-api-key",&self.key).header("anthropic-version","2023-06-01")
            .json(&json!({"model":"MiniMax-M2.7","max_tokens":500,"system":system,"messages":[{"role":"user","content":[{"type":"text","text":content}]}],"temperature":0.1}))
            .send().await.map_err(|_|())?.error_for_status().map_err(|_|())?;
        let value: Value = response.json().await.map_err(|_| ())?;
        Ok(parse_facts(&value))
    }
}
impl FactExtractor for MinimaxClient {
    fn extract(&self, content: String) -> Pin<Box<dyn Future<Output = Vec<String>> + Send + '_>> {
        Box::pin(async move {
            match self.request(&content).await {
                Ok(facts) => facts,
                Err(()) => {
                    tracing::warn!("Fact extraction unavailable; storing raw memory");
                    vec![]
                }
            }
        })
    }
}
pub fn parse_facts(value: &Value) -> Vec<String> {
    let Some(blocks) = value["content"].as_array() else {
        return vec![];
    };
    let text: String = blocks
        .iter()
        .filter(|b| b["type"] == "text")
        .filter_map(|b| b["text"].as_str())
        .collect();
    let text = text.trim();
    let text = if let Some(rest) = text
        .strip_prefix("```json")
        .or_else(|| text.strip_prefix("```"))
    {
        rest.split("```").next().unwrap_or("").trim()
    } else {
        text
    };
    serde_json::from_str::<Value>(text)
        .ok()
        .and_then(|v| v["facts"].as_array().cloned())
        .unwrap_or_default()
        .iter()
        .filter_map(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
        .map(str::to_owned)
        .collect()
}
#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        extract::State,
        http::{HeaderMap, StatusCode},
        response::IntoResponse,
        routing::post,
        Json, Router,
    };
    use std::{
        path::PathBuf,
        sync::{Arc, Mutex},
    };

    #[derive(Clone)]
    struct MockState {
        calls: Arc<Mutex<Vec<(HeaderMap, Value)>>>,
        status: StatusCode,
        body: String,
    }

    struct MockMessages {
        base_url: String,
        calls: Arc<Mutex<Vec<(HeaderMap, Value)>>>,
        task: tokio::task::JoinHandle<()>,
    }

    impl Drop for MockMessages {
        fn drop(&mut self) {
            self.task.abort();
        }
    }

    async fn mock_messages(status: StatusCode, body: &str) -> MockMessages {
        async fn handle(
            State(state): State<MockState>,
            headers: HeaderMap,
            Json(body): Json<Value>,
        ) -> impl IntoResponse {
            state.calls.lock().unwrap().push((headers, body));
            (state.status, state.body)
        }
        let calls = Arc::new(Mutex::new(Vec::new()));
        let app = Router::new()
            .route("/anthropic/v1/messages", post(handle))
            .with_state(MockState {
                calls: calls.clone(),
                status,
                body: body.into(),
            });
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base_url = format!("http://{}/anthropic/", listener.local_addr().unwrap());
        let task = tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        MockMessages {
            base_url,
            calls,
            task,
        }
    }

    fn config(base_url: &str, key: &str) -> Config {
        Config {
            port: 0,
            jwt_secret: "synthetic-only-unused-signing-key".into(),
            jwt_issuer: "ranxin-control".into(),
            control_url: "http://127.0.0.1:1".into(),
            trusted_proxy_ips: Vec::new(),
            postgres_host: "127.0.0.1".into(),
            postgres_port: 1,
            postgres_user: "unused-llm-test".into(),
            postgres_password: "synthetic-only".into(),
            postgres_db: "db_ranxin_memory_test".into(),
            llm_key: key.into(),
            llm_url: base_url.into(),
            model_dir: PathBuf::from("unused-llm-test-models"),
            build_time: "synthetic-build-time".into(),
        }
    }

    #[tokio::test]
    async fn messages_request_preserves_minimax_contract_and_original_prompt() {
        let mock = mock_messages(
            StatusCode::OK,
            r#"{"content":[{"type":"text","text":"{\"facts\":[\"喜欢 Rust\",\"使用中文\"]}"}]}"#,
        )
        .await;
        let client = MinimaxClient::new(&config(&mock.base_url, "synthetic-api-key")).unwrap();
        let before = chrono::Utc::now().format("%Y-%m-%d").to_string();
        let facts = client.extract("我喜欢 Rust，也使用中文。".into()).await;
        let after = chrono::Utc::now().format("%Y-%m-%d").to_string();
        assert_eq!(facts, vec!["喜欢 Rust", "使用中文"]);
        let calls = mock.calls.lock().unwrap();
        assert_eq!(calls.len(), 1);
        let (headers, body) = &calls[0];
        assert_eq!(headers["x-api-key"], "synthetic-api-key");
        assert_eq!(headers["anthropic-version"], "2023-06-01");
        assert_eq!(headers["content-type"], "application/json");
        assert_eq!(body["model"], "MiniMax-M2.7");
        assert_eq!(body["max_tokens"], 500);
        assert_eq!(body["temperature"], 0.1);
        assert_eq!(
            body["messages"],
            json!([{"role":"user","content":[{"type":"text","text":"我喜欢 Rust，也使用中文。"}]}])
        );
        assert!(
            body["system"] == FACT_PROMPT.replace("{date}", &before)
                || body["system"] == FACT_PROMPT.replace("{date}", &after)
        );
        assert!(!body["system"].as_str().unwrap().contains("{date}"));
    }

    #[tokio::test]
    async fn server_failure_returns_empty_facts_for_raw_memory_fallback() {
        let mock = mock_messages(StatusCode::INTERNAL_SERVER_ERROR, "unavailable").await;
        let client = MinimaxClient::new(&config(&mock.base_url, "synthetic-api-key")).unwrap();
        assert!(client
            .extract("保存原文而不是丢弃记忆".into())
            .await
            .is_empty());
        assert_eq!(mock.calls.lock().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn malformed_messages_responses_return_empty_facts() {
        for body in [
            "not-json",
            r#"{"content":[{"type":"text","text":"not facts JSON"}]}"#,
            r#"{"content":[{"type":"text","text":"{\"facts\":null}"}]}"#,
            r#"{"unexpected":"shape"}"#,
        ] {
            let mock = mock_messages(StatusCode::OK, body).await;
            let client = MinimaxClient::new(&config(&mock.base_url, "synthetic-api-key")).unwrap();
            assert!(client.extract("原始文本".into()).await.is_empty());
            assert_eq!(mock.calls.lock().unwrap().len(), 1);
        }
    }

    #[tokio::test]
    async fn missing_key_or_empty_content_never_contacts_messages_endpoint() {
        let mock = mock_messages(StatusCode::OK, r#"{"content":[]}"#).await;
        let missing_key = MinimaxClient::new(&config(&mock.base_url, "")).unwrap();
        assert!(missing_key.extract("原始文本".into()).await.is_empty());
        let configured = MinimaxClient::new(&config(&mock.base_url, "synthetic-api-key")).unwrap();
        assert!(configured.extract(" \n\t".into()).await.is_empty());
        assert!(mock.calls.lock().unwrap().is_empty());
    }

    #[test]
    fn parses_fenced_text_and_ignores_non_strings() {
        assert_eq!(
            parse_facts(
                &json!({"content":[{"type":"thinking","text":"ignored"},{"type":"text","text":"```json\n{\"facts\":[\"喜欢 Rust\",1,\"\"]}\n```"}]})
            ),
            vec!["喜欢 Rust"]
        );
    }
    #[test]
    fn malformed_result_is_raw_fallback() {
        assert!(parse_facts(&json!({"content":[{"type":"text","text":"not json"}]})).is_empty());
    }
}
