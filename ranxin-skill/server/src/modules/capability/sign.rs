use crate::error::{Error, Result};
use axum::http::StatusCode;
use base64::{engine::general_purpose::STANDARD, Engine};
use ranxin_skill::package::sha256;
use serde::Deserialize;
use std::{
    collections::BTreeMap,
    io::Write,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::RwLock,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use uuid::Uuid;

const VERSION: &str = "v1";
const WINDOW_SECONDS: i64 = 60;

#[derive(Clone)]
struct Entry {
    public_key: String,
    user_id: i32,
    can_write: bool,
}

/// 通过验签的调用者，`user_id` 来自 control 的签名者目录。
pub struct Principal {
    pub name: String,
    pub user_id: i32,
    pub can_write: bool,
}

/// Verifies OpenSSH signatures over the canonical request string.
///
/// The signer directory is either a single static line (`CAPABILITY_SIGNER`)
/// or pulled from control (`CAPABILITY_SIGNERS_URL`). Every request names its
/// principal; the matching public key is looked up, never taken from the request.
pub struct Verifier {
    namespace: String,
    source: Option<String>,
    signers: RwLock<BTreeMap<String, Entry>>,
    path: PathBuf,
}

impl Verifier {
    /// 静态单签名者，供测试与无 control 的离线环境使用。
    pub fn new(signer: &str, namespace: &str) -> Option<Self> {
        let signer = signer.trim();
        if signer.is_empty() {
            return None;
        }
        let mut parts = signer.splitn(2, char::is_whitespace);
        let principal = parts.next()?.to_owned();
        let public_key = parts.next()?.trim().to_owned();
        if !valid_principal(&principal) || public_key.is_empty() {
            return None;
        }
        if public_key.contains('\n') || public_key.contains('\r') {
            return None;
        }
        let namespace = match namespace.trim() {
            "" => "ranxin-skill",
            value => value,
        };
        let path = std::env::temp_dir().join(format!("ranxin-capability-signers-{namespace}"));
        let mut entries = BTreeMap::new();
        entries.insert(
            principal,
            Entry {
                public_key,
                user_id: 1,
                can_write: true,
            },
        );
        write(&path, &entries).ok()?;
        Some(Self {
            namespace: namespace.to_owned(),
            source: std::env::var("CAPABILITY_SIGNERS_URL")
                .ok()
                .filter(|value| !value.trim().is_empty()),
            signers: RwLock::new(entries),
            path,
        })
    }

    pub fn from_env() -> Option<Self> {
        let namespace = std::env::var("CAPABILITY_NAMESPACE")
            .ok()
            .unwrap_or_else(|| "ranxin-skill".into());
        if let Ok(signer) = std::env::var("CAPABILITY_SIGNER") {
            if !signer.trim().is_empty() {
                return Self::new(&signer, &namespace);
            }
        }
        let source = std::env::var("CAPABILITY_SIGNERS_URL")
            .ok()
            .filter(|value| !value.trim().is_empty())?;
        let namespace = match namespace.trim() {
            "" => "ranxin-skill".to_owned(),
            value => value.to_owned(),
        };
        Some(Self {
            path: std::env::temp_dir().join(format!("ranxin-capability-signers-{namespace}")),
            namespace,
            source: Some(source),
            signers: RwLock::new(BTreeMap::new()),
        })
    }

    /// 从 control 拉取签名者目录。失败时保留旧目录，不清空。
    pub async fn refresh(&self, http: &reqwest::Client) -> bool {
        let Some(source) = self.source.as_deref() else {
            return false;
        };
        let Ok(response) = http
            .get(source)
            .timeout(Duration::from_secs(8))
            .send()
            .await
        else {
            return false;
        };
        if !response.status().is_success() {
            return false;
        }
        let Ok(body) = response.json::<Directory>().await else {
            return false;
        };
        let now = chrono::Utc::now();
        let mut entries = BTreeMap::new();
        for item in body.data {
            if !valid_principal(&item.principal) || item.public_key.contains('\n') {
                continue;
            }
            if item.expires_at.is_some_and(|expires| expires <= now) {
                continue;
            }
            entries.insert(
                item.principal,
                Entry {
                    public_key: item.public_key,
                    user_id: item.user_id,
                    can_write: item.can_write,
                },
            );
        }
        // 拉取成功即信任结果，包括空目录：撤销必须立即生效。
        // 网络或解析失败才保留旧目录。
        if write(&self.path, &entries).is_err() {
            return false;
        }
        if let Ok(mut signers) = self.signers.write() {
            *signers = entries;
        }
        true
    }

    pub fn is_remote(&self) -> bool {
        self.source.is_some()
    }

    pub fn namespace(&self) -> &str {
        &self.namespace
    }

    /// 上报最近一次成功调用。缺少远程目录时静默跳过。
    pub async fn touch(&self, http: &reqwest::Client, principal: &str) {
        let Some(source) = self.source.as_deref() else {
            return;
        };
        let Some(base) = source.strip_suffix("/allowed") else {
            return;
        };
        let _ = http
            .post(format!("{base}/touch"))
            .timeout(Duration::from_secs(3))
            .json(&serde_json::json!({ "principal": principal }))
            .send()
            .await;
    }

    pub fn verify(
        &self,
        principal: &str,
        method: &str,
        path: &str,
        body: &[u8],
        canon: &str,
        signature: &str,
    ) -> Result<Principal> {
        let entry = {
            let signers = self
                .signers
                .read()
                .map_err(|_| Error::unavailable("签名目录不可用"))?;
            signers
                .get(principal)
                .cloned()
                .ok_or_else(|| denied("未知签名者"))?
        };
        let canon = STANDARD
            .decode(canon.trim())
            .map_err(|_| bad("签名串编码无效"))?;
        let signature = STANDARD
            .decode(signature.trim())
            .map_err(|_| bad("签名编码无效"))?;
        let canon = String::from_utf8(canon).map_err(|_| bad("签名串不是有效文本"))?;
        let fields: Vec<&str> = canon.split('|').collect();
        if fields.len() != 5 || fields[0] != VERSION {
            return Err(bad("签名串格式无效"));
        }
        if !fields[1].eq_ignore_ascii_case(method) || fields[2] != path {
            return Err(denied("签名与实际请求不匹配"));
        }
        let issued = fields[4].parse::<i64>().map_err(|_| bad("签名时间无效"))?;
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|_| Error::unavailable("系统时间异常"))?
            .as_secs() as i64;
        if (now - issued).abs() > WINDOW_SECONDS {
            return Err(denied("签名已过期"));
        }
        if fields[3] != sha256(body) {
            return Err(denied("请求内容与签名不符"));
        }
        self.open_ssh(principal, &canon, &signature)?;
        Ok(Principal {
            name: principal.to_owned(),
            user_id: entry.user_id,
            can_write: entry.can_write,
        })
    }

    fn open_ssh(&self, principal: &str, canon: &str, signature: &[u8]) -> Result<()> {
        let file = std::env::temp_dir().join(format!("rx-signature-{}", Uuid::new_v4()));
        std::fs::write(&file, signature).map_err(|_| Error::unavailable("无法写入临时签名"))?;
        let mut child = match Command::new("ssh-keygen")
            .args(["-Y", "verify", "-f"])
            .arg(&self.path)
            .args(["-I", principal, "-n", &self.namespace, "-s"])
            .arg(&file)
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
        {
            Ok(child) => child,
            Err(_) => {
                let _ = std::fs::remove_file(&file);
                return Err(Error::unavailable("签名验证组件不可用"));
            }
        };
        let written = child
            .stdin
            .take()
            .map(|mut stdin| stdin.write_all(canon.as_bytes()))
            .is_some_and(|result| result.is_ok());
        let status = child.wait();
        let _ = std::fs::remove_file(&file);
        if !written {
            return Err(Error::unavailable("签名验证失败"));
        }
        match status {
            Ok(status) if status.success() => Ok(()),
            Ok(_) => Err(denied("签名无效")),
            Err(_) => Err(Error::unavailable("签名验证失败")),
        }
    }
}

#[derive(Deserialize)]
struct Directory {
    data: Vec<DirectoryItem>,
}

#[derive(Deserialize)]
struct DirectoryItem {
    principal: String,
    public_key: String,
    user_id: i32,
    expires_at: Option<chrono::DateTime<chrono::Utc>>,
    #[serde(default)]
    can_write: bool,
}

fn write(path: &Path, entries: &BTreeMap<String, Entry>) -> std::io::Result<()> {
    let content: String = entries
        .iter()
        .map(|(principal, entry)| format!("{principal} {}\n", entry.public_key))
        .collect();
    let temp = path.with_extension(format!("tmp-{}", Uuid::new_v4()));
    std::fs::write(&temp, content)?;
    std::fs::rename(&temp, path)
}

fn valid_principal(value: &str) -> bool {
    let mut bytes = value.bytes();
    let Some(first) = bytes.next() else {
        return false;
    };
    value.len() <= 64
        && (first.is_ascii_lowercase() || first.is_ascii_digit())
        && bytes.all(|byte| {
            byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-' || byte == b'_'
        })
}

fn bad(message: &str) -> Error {
    Error(StatusCode::BAD_REQUEST, message.into())
}

fn denied(message: &str) -> Error {
    Error(StatusCode::UNAUTHORIZED, message.into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    fn now() -> i64 {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_secs() as i64
    }

    fn keygen(dir: &Path) -> String {
        let key = dir.join("id");
        let status = Command::new("ssh-keygen")
            .args(["-t", "ed25519", "-f"])
            .arg(&key)
            .args(["-N", "", "-C", "ranxin-capability-test", "-q"])
            .status()
            .expect("ssh-keygen is required for this test");
        assert!(status.success());
        std::fs::read_to_string(dir.join("id.pub"))
            .unwrap()
            .trim()
            .to_owned()
    }

    fn sign(key: &Path, namespace: &str, canon: &str) -> Vec<u8> {
        let mut child = Command::new("ssh-keygen")
            .args(["-Y", "sign", "-f"])
            .arg(key)
            .args(["-n", namespace, "-"])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .expect("ssh-keygen sign");
        {
            let mut stdin = child.stdin.take().unwrap();
            stdin.write_all(canon.as_bytes()).unwrap();
        }
        let output = child.wait_with_output().unwrap();
        assert!(output.status.success());
        output.stdout
    }

    fn b64(value: &[u8]) -> String {
        STANDARD.encode(value)
    }

    #[test]
    fn accepts_valid_signature_and_rejects_tampering() {
        let dir = std::env::temp_dir().join(format!("rx-sign-test-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let public = keygen(&dir);
        let namespace = "ranxin-skill-test";
        let verifier = Verifier::new(&format!("tester {public}"), namespace).unwrap();
        let key = dir.join("id");
        let path = "/api/capability/list_folders";
        let body = b"{}";
        let canon = format!("v1|POST|{path}|{}|{}", sha256(body), now());
        let signature = sign(&key, namespace, &canon);
        assert!(verifier
            .verify(
                "tester",
                "POST",
                path,
                body,
                &b64(canon.as_bytes()),
                &b64(&signature)
            )
            .is_ok());
        assert!(verifier
            .verify(
                "tester",
                "POST",
                path,
                b"{\"x\":1}",
                &b64(canon.as_bytes()),
                &b64(&signature)
            )
            .is_err());
        assert!(verifier
            .verify(
                "tester",
                "POST",
                "/api/capability/search_skills",
                body,
                &b64(canon.as_bytes()),
                &b64(&signature)
            )
            .is_err());
        assert!(verifier
            .verify(
                "stranger",
                "POST",
                path,
                body,
                &b64(canon.as_bytes()),
                &b64(&signature)
            )
            .is_err());
        let stale = format!("v1|POST|{path}|{}|{}", sha256(body), now() - 120);
        let stale_signature = sign(&key, namespace, &stale);
        assert!(verifier
            .verify(
                "tester",
                "POST",
                path,
                body,
                &b64(stale.as_bytes()),
                &b64(&stale_signature)
            )
            .is_err());
        let wrong_namespace = sign(&key, "other-service", &canon);
        assert!(verifier
            .verify(
                "tester",
                "POST",
                path,
                body,
                &b64(canon.as_bytes()),
                &b64(&wrong_namespace)
            )
            .is_err());
        let upload = "/api/capability/upload_skill?version=1.0.0&tags=operations&folder_id=abc";
        let upload_canon = format!("v1|POST|{upload}|{}|{}", sha256(b"pkg"), now());
        let upload_signature = sign(&key, namespace, &upload_canon);
        assert!(verifier
            .verify(
                "tester",
                "POST",
                upload,
                b"pkg",
                &b64(upload_canon.as_bytes()),
                &b64(&upload_signature)
            )
            .is_ok());
        assert!(verifier
            .verify(
                "tester",
                "POST",
                "/api/capability/upload_skill?version=1.0.0&tags=operations&folder_id=xyz",
                b"pkg",
                &b64(upload_canon.as_bytes()),
                &b64(&upload_signature)
            )
            .is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
