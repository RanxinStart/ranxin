use super::cache;
use ranxin_skill::package::{sha256, valid_filename, valid_name, valid_version, MAX_PACKAGE};
use serde::{Deserialize, Serialize};
use std::{
    io::{Read, Write},
    path::PathBuf,
    time::Duration,
};

pub struct Client {
    http: reqwest::Client,
    origin: reqwest::Url,
    root: PathBuf,
}

#[derive(Deserialize, Serialize)]
pub struct Release {
    pub name: String,
    pub version: String,
    pub description: String,
    #[serde(default)]
    pub folder_id: Option<uuid::Uuid>,
    #[serde(default)]
    pub tags: Vec<String>,
    pub sha256: String,
}

impl Client {
    pub fn from_env() -> Result<Self, String> {
        let value = std::env::var("RANXIN_SKILL_URL").map_err(|_| "需要设置 RANXIN_SKILL_URL")?;
        let origin = reqwest::Url::parse(&value).map_err(|_| "技能库地址格式无效")?;
        let local_http =
            origin.scheme() == "http" && matches!(origin.host_str(), Some("127.0.0.1" | "[::1]"));
        if !(origin.scheme() == "https" || local_http)
            || origin.host().is_none()
            || !origin.username().is_empty()
            || origin.password().is_some()
            || origin.query().is_some()
            || origin.fragment().is_some()
            || origin.path() != "/"
        {
            return Err("技能库地址必须是 HTTPS 根地址（本机回环测试可用 HTTP）".into());
        }
        let user_dir = std::env::var_os("LOCALAPPDATA")
            .or_else(|| std::env::var_os("HOME"))
            .map(PathBuf::from)
            .ok_or("找不到用户目录")?;
        let root = std::env::var_os("RANXIN_SKILL_CACHE")
            .map(PathBuf::from)
            .unwrap_or_else(|| user_dir.join(".ranxin-skill"))
            .join(sha256(origin.as_str().as_bytes()));
        if !root.is_absolute() {
            return Err("技能缓存需要使用绝对路径".into());
        }
        let http = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(5))
            .timeout(Duration::from_secs(30))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .map_err(|_| "无法初始化 HTTP 客户端")?;
        Ok(Self { http, origin, root })
    }

    fn url(&self, path: &str) -> reqwest::Url {
        self.origin.join(path).expect("valid API path")
    }

    pub async fn login(&self, username: &str) -> Result<(), String> {
        let mut password = String::new();
        std::io::stdin()
            .take(8192)
            .read_to_string(&mut password)
            .map_err(|_| "无法读取标准输入密码")?;
        let response = self.http.post(self.url("/api/auth/login"))
            .json(&serde_json::json!({"username": username, "password": password.trim_end_matches(['\r', '\n'])}))
            .send().await.map_err(|_| "无法连接技能库")?;
        if !response.status().is_success() {
            return Err(format!("登录失败 ({})", response.status()));
        }
        let token = response
            .headers()
            .get_all(reqwest::header::SET_COOKIE)
            .iter()
            .filter_map(|value| value.to_str().ok())
            .filter_map(|value| value.split(';').next())
            .find_map(|value| value.strip_prefix("auth_token="))
            .ok_or("登录响应缺少会话")?
            .to_owned();
        let user: serde_json::Value =
            serde_json::from_slice(&limited(response, 8192).await?).map_err(|_| "登录响应无效")?;
        if user["role"] != "viewer" {
            return Err("本机 MCP 使用 viewer 账号登录".into());
        }
        cache::private_dir(&self.root).map_err(|_| "无法创建用户缓存")?;
        let temporary = self.root.join(format!(".session-{}", uuid::Uuid::new_v4()));
        let result = (|| -> std::io::Result<()> {
            let mut options = std::fs::OpenOptions::new();
            options.create_new(true).write(true);
            #[cfg(unix)]
            {
                use std::os::unix::fs::OpenOptionsExt;
                options.mode(0o600);
            }
            let mut file = options.open(&temporary)?;
            file.write_all(token.as_bytes())?;
            file.sync_all()?;
            drop(file);
            std::fs::rename(&temporary, self.root.join("session"))
        })();
        if result.is_err() {
            let _ = std::fs::remove_file(temporary);
            return Err("无法保存本机会话".into());
        }
        eprintln!("技能库登录成功");
        Ok(())
    }

    async fn request(
        &self,
        path: &str,
        query: &[(&str, &str)],
    ) -> Result<reqwest::Response, String> {
        let token = tokio::fs::read_to_string(self.root.join("session"))
            .await
            .map_err(|_| "请先通过 ranxin-skill-mcp login 登录")?;
        let response = self
            .http
            .get(self.url(path))
            .query(query)
            .bearer_auth(token.trim())
            .send()
            .await
            .map_err(|_| "无法连接技能库")?;
        match response.status().as_u16() {
            200 => Ok(response),
            401 => Err("会话已过期或撤销，请重新登录".into()),
            404 => Err("找不到已发布的技能或版本".into()),
            _ => Err(format!("技能库请求失败 ({})", response.status())),
        }
    }

    pub async fn folders(&self) -> Result<String, String> {
        let response = self.request("/api/skills/catalog/folders", &[]).await?;
        String::from_utf8(limited(response, 1024 * 1024).await?)
            .map_err(|_| "技能文件夹响应异常".into())
    }

    pub async fn search(
        &self,
        query: Option<&str>,
        tags: &[String],
        folder_id: Option<&str>,
    ) -> Result<Vec<Release>, String> {
        let tags = ranxin_skill::tags::validate(tags, false)?.join(",");
        let mut params = vec![("q", query.unwrap_or("")), ("tags", &tags)];
        if let Some(id) = folder_id {
            params.push(("folder_id", id));
        }
        let response = self.request("/api/skills", &params).await?;
        serde_json::from_slice(&limited(response, 1024 * 1024).await?)
            .map_err(|_| "技能目录响应异常".into())
    }

    pub async fn resolve(&self, name: &str, version: Option<&str>) -> Result<Release, String> {
        if !valid_name(name) || version.is_some_and(|version| !valid_version(version)) {
            return Err("技能名称或版本格式无效".into());
        }
        let query: Vec<_> = version
            .map(|version| ("version", version))
            .into_iter()
            .collect();
        let response = self.request(&format!("/api/skills/{name}"), &query).await?;
        let release: Release = serde_json::from_slice(&limited(response, 8192).await?)
            .map_err(|_| "技能元数据响应异常")?;
        if release.name != name
            || !valid_version(&release.version)
            || version.is_some_and(|version| version != release.version)
            || release.sha256.len() != 64
            || !release.sha256.bytes().all(|byte| byte.is_ascii_hexdigit())
        {
            return Err("技能元数据校验失败".into());
        }
        Ok(release)
    }

    pub async fn upload(
        &self,
        path: &std::path::Path,
        version: &str,
        tags: &[String],
        destination: &ranxin_skill::folders::Destination,
    ) -> Result<String, String> {
        use tokio::io::AsyncReadExt;
        let tags = ranxin_skill::tags::validate(tags, true)?.join(",");
        destination.validate()?;
        let filename = path
            .file_name()
            .and_then(|name| name.to_str())
            .filter(|name| valid_filename(name))
            .ok_or("需要已打包的 .skill 文件")?;
        if !path.is_absolute() || !valid_version(version) {
            return Err("请提供本机绝对路径及 1.2.3 格式的版本".into());
        }
        let key = std::env::var("RANXIN_SKILL_MCP_KEY")
            .ok()
            .filter(|key| !key.trim().is_empty())
            .ok_or("请通过 RANXIN_SKILL_MCP_KEY 配置绑定管理员账号的 skill:write 客户端 Key")?;
        let metadata = tokio::fs::symlink_metadata(path)
            .await
            .map_err(|_| "无法读取技能包文件属性")?;
        if !metadata.is_file() || metadata.len() == 0 || metadata.len() > MAX_PACKAGE as u64 {
            return Err("要求普通 .skill 文件，大小为 1 字节至 16 MiB".into());
        }
        let file = tokio::fs::File::open(path)
            .await
            .map_err(|_| "无法打开技能包")?;
        let mut bytes = Vec::new();
        file.take(MAX_PACKAGE as u64 + 1)
            .read_to_end(&mut bytes)
            .await
            .map_err(|_| "无法读取技能包")?;
        if bytes.is_empty() || bytes.len() > MAX_PACKAGE {
            return Err("技能包大小超出限制".into());
        }
        let response = self
            .http
            .put(self.url(&format!("/api/skill-transfers/drafts/{version}/{filename}")))
            .query(&[("tags", tags)])
            .query(destination)
            .header("x-api-key", key)
            .header("content-type", "application/octet-stream")
            .body(bytes)
            .send()
            .await
            .map_err(|_| "技能包直传失败")?;
        let status = response.status();
        let data = limited(response, 8192).await?;
        if !status.is_success() {
            let detail = serde_json::from_slice::<serde_json::Value>(&data)
                .ok()
                .and_then(|value| value["error"].as_str().map(str::to_owned))
                .unwrap_or_default();
            return Err(format!("上传失败 ({status}) {detail}"));
        }
        let draft: serde_json::Value = serde_json::from_slice(&data).map_err(|_| "草稿响应异常")?;
        Ok(serde_json::json!({
            "draft_id": draft["id"], "name": draft["name"],
            "version": draft["version"], "sha256": draft["sha256"], "tags": draft["tags"], "folder_id": draft["folder_id"], "published": draft["published"]
        })
        .to_string())
    }

    async fn package_bytes(&self, release: &Release) -> Result<Vec<u8>, String> {
        let response = self
            .request(
                &format!(
                    "/api/skills/{}/versions/{}/download",
                    release.name, release.version
                ),
                &[],
            )
            .await?;
        let bytes = limited(response, MAX_PACKAGE).await?;
        if sha256(&bytes) != release.sha256 {
            return Err("技能包 SHA-256 不匹配".into());
        }
        Ok(bytes)
    }

    pub async fn export(
        &self,
        release: &Release,
        directory: &std::path::Path,
    ) -> Result<PathBuf, String> {
        use tokio::io::AsyncWriteExt;
        if !directory.is_absolute()
            || !tokio::fs::metadata(directory)
                .await
                .is_ok_and(|info| info.is_dir())
        {
            return Err("请提供已存在的绝对目录路径".into());
        }
        let destination = directory.join(format!("{}-{}.skill", release.name, release.version));
        if tokio::fs::symlink_metadata(&destination).await.is_ok() {
            return Err("目标文件已存在".into());
        }
        let bytes = self.package_bytes(release).await?;
        let temporary = directory.join(format!(".{}.pending", uuid::Uuid::new_v4()));
        let mut file = tokio::fs::OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(&temporary)
            .await
            .map_err(|_| "无法创建导出临时文件")?;
        let result = async {
            file.write_all(&bytes).await?;
            file.sync_all().await?;
            drop(file);
            tokio::fs::hard_link(&temporary, &destination).await
        }
        .await;
        let _ = tokio::fs::remove_file(&temporary).await;
        result.map_err(|_| "无法保存 .skill，目标文件可能已存在")?;
        Ok(destination)
    }

    pub async fn prepare(&self, release: &Release) -> Result<cache::CachedSkill, String> {
        let directory = self
            .root
            .join("packages")
            .join(&release.name)
            .join(&release.version);
        cache::private_dir(&directory).map_err(|_| "无法创建技能缓存")?;
        let destination = directory.join(&release.sha256);
        let cached = destination.clone();
        let digest = release.sha256.clone();
        if let Some(cached) = tokio::task::spawn_blocking(move || cache::checked(&cached, &digest))
            .await
            .unwrap_or(None)
        {
            return Ok(cached);
        }
        let bytes = self.package_bytes(release).await?;
        let name = release.name.clone();
        let digest = release.sha256.clone();
        tokio::task::spawn_blocking(move || cache::install(&destination, &name, &digest, &bytes))
            .await
            .map_err(|_| "缓存处理失败")?
    }
}

async fn limited(mut response: reqwest::Response, max: usize) -> Result<Vec<u8>, String> {
    let mut data = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "下载中断")? {
        if chunk.len() > max - data.len() {
            return Err("下载大小超过限制".into());
        }
        data.extend_from_slice(&chunk);
    }
    Ok(data)
}
