//! YouGuan 引擎插件契约（API v1）
//!
//! 设计原则：**危险的、需要权限的、需要还原保证的事情全部沉到宿主，引擎差异全部上浮到插件。**
//!
//! - 插件只负责「认识这个引擎」：探测、解包、取词、回写的数据变换
//! - 宿主负责「动这个游戏」：进程、文件落盘、备份、回滚日志、超时、崩溃隔离
//!
//! 传输：一行一个 JSON 对象（NDJSON），stdin 收请求，stdout 回响应。
//! 生命周期：一次调用 = 一个进程。宿主写一行请求 → 读完响应 → 结束进程。
//! 这样插件崩溃不会拖垮宿主，也没有状态残留。

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// 契约版本。破坏性变更时递增，宿主拒绝加载不匹配的插件。
pub const API_VERSION: u32 = 1;

// ── 错误码 ─────────────────────────────────────────────────────────
/// 归档/资源格式不认识（例如自定义加壳包）
pub const E_UNSUPPORTED_VARIANT: &str = "UNSUPPORTED_VARIANT";
/// 文件存在但不是预期格式
pub const E_INVALID_FORMAT: &str = "INVALID_FORMAT";
/// 文件系统错误
pub const E_IO: &str = "IO";
/// 请求参数缺失或非法
pub const E_BAD_PARAMS: &str = "BAD_PARAMS";
/// 未知能力
pub const E_UNKNOWN_METHOD: &str = "UNKNOWN_METHOD";
/// 功能尚未实现（插件显式声明能力边界）
pub const E_NOT_IMPLEMENTED: &str = "NOT_IMPLEMENTED";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RpcRequest {
    pub id: u64,
    pub method: String,
    #[serde(default)]
    pub params: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RpcError {
    pub code: String,
    pub message: String,
    /// 可供人工判读的上下文（路径、字节偏移、实际值等）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub detail: Option<Value>,
}

impl RpcError {
    pub fn new(code: &str, message: impl Into<String>) -> Self {
        Self { code: code.to_string(), message: message.into(), detail: None }
    }

    pub fn with_detail(code: &str, message: impl Into<String>, detail: Value) -> Self {
        Self { code: code.to_string(), message: message.into(), detail: Some(detail) }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RpcResponse {
    pub id: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub result: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<RpcError>,
}

impl RpcResponse {
    pub fn ok(id: u64, result: Value) -> Self {
        Self { id, result: Some(result), error: None }
    }

    pub fn err(id: u64, error: RpcError) -> Self {
        Self { id, result: None, error: Some(error) }
    }
}

/// 插件 → 宿主的单向通知（无 id，宿主不会为它回包）
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RpcNotice {
    pub method: String,
    pub params: Value,
}

// ── 清单 ───────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    /// 插件唯一 id，小写短横线。同一 id 只加载一次（先到先得）。
    pub id: String,
    pub name: String,
    pub version: String,
    pub api_version: u32,
    #[serde(default)]
    pub description: String,
    /// 该插件覆盖的引擎标识，用于 UI 分组与自动选择
    #[serde(default)]
    pub engines: Vec<String>,
    /// 该插件实现的能力，宿主据此决定是否调用
    #[serde(default)]
    pub capabilities: Vec<String>,
    /// 面向用户的能力 id（如 `translate.file` / `editor.maps`）。
    ///
    /// 与 `capabilities`（RPC 方法名）是两层：方法名是插件内部实现，
    /// `provides` 是 UI 用来决定"这个入口该不该亮"的契约。
    /// 留空时宿主会按 `capabilities` 推导，老插件无需改动。
    #[serde(default)]
    pub provides: Vec<String>,
    /// 能力通道：
    /// - `process`（默认）—— 能力由插件进程通过 NDJSON RPC 提供
    /// - `live`     —— 能力由游戏内运行时通道提供（注入脚本后起 HTTP 服务），
    ///   插件自身只实现 `probe`；宿主会把非 probe 的 RPC 调用挡回去并说明原因
    ///
    /// 这不是"内置"标记：`live` 插件和普通插件走同一个发现、探测、能力表，
    /// 差别只在能力由谁执行。
    #[serde(default = "default_channel")]
    pub channel: String,
    /// 生命周期归属：
    /// - `manual`（默认）—— 补丁由用户显式安装，宿主不碰
    /// - `managed`        —— 宿主托管：启动前 `prepare`，退出后按清单还原
    ///
    /// 判据是「谁该为这个引擎承担改文件的后果」。MV/MZ 只是在 index.html 里加一行
    /// script，宿主托管天经地义；VX Ace 要替换整个几十 MB 归档，必须用户点头。
    #[serde(default = "default_lifecycle")]
    pub lifecycle: String,
    pub entry: EntrySpec,
}

fn default_channel() -> String {
    "process".to_string()
}

fn default_lifecycle() -> String {
    "manual".to_string()
}

impl Manifest {
    /// 归一化后的通道名：只认 `live`，其余一律按 `process` 处理
    pub fn channel(&self) -> &str {
        if self.channel == "live" { "live" } else { "process" }
    }

    /// 归一化后的生命周期：只认 `managed`，其余一律按 `manual` 处理。
    ///
    /// 默认偏保守：插件写错字段时宁可让用户手动装，也不要在启动时悄悄改游戏文件。
    pub fn lifecycle(&self) -> &str {
        if self.lifecycle == "managed" { "managed" } else { "manual" }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EntrySpec {
    /// 目前只支持 "exe"
    pub kind: String,
    /// 相对插件目录的路径；宿主找不到时会额外尝试 target/release 与 target/debug
    pub path: String,
}

// ── 能力载荷 ───────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbeResult {
    /// 是否识别为本插件支持的引擎
    pub matched: bool,
    /// 引擎标识，如 rpgmaker-vxace
    pub engine_id: String,
    /// 展示名，如 RPG Maker VX Ace
    pub display_name: String,
    /// 0.0 - 1.0
    pub confidence: f32,
    /// 判定依据，逐条可读（"Game.ini 含 Scripts=" 之类），便于用户理解为何命中
    #[serde(default)]
    pub evidence: Vec<String>,
    /// 细分变体，如 rgssad-v3 / fux2pack / unknown
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub variant: Option<String>,
    /// matched 为 false 时说明原因
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveEntry {
    /// 归档内路径（统一正斜杠）
    pub path: String,
    pub size: u64,
    pub offset: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UnpackResult {
    pub variant: String,
    pub total: usize,
    /// 实际写出到磁盘的文件数（未指定 outDir 时为 0）
    pub written: usize,
    #[serde(default)]
    pub skipped: Vec<String>,
    #[serde(default)]
    pub entries: Vec<ArchiveEntry>,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse(lifecycle: Option<&str>) -> Manifest {
        let mut raw = serde_json::json!({
            "id": "x", "name": "X", "version": "0", "apiVersion": 1,
            "entry": { "kind": "exe", "path": "a.exe" }
        });
        if let Some(l) = lifecycle {
            raw["lifecycle"] = serde_json::json!(l);
        }
        serde_json::from_value(raw).unwrap()
    }

    /// 默认必须偏保守：插件没写 lifecycle 时，宿主不该在启动流程里动游戏文件。
    #[test]
    fn lifecycle_defaults_to_manual_and_rejects_unknown() {
        assert_eq!(parse(None).lifecycle(), "manual");
        assert_eq!(parse(Some("managed")).lifecycle(), "managed");
        assert_eq!(parse(Some("auto")).lifecycle(), "manual");
        assert_eq!(parse(Some("")).lifecycle(), "manual");
    }

    #[test]
    fn channel_defaults_to_process_and_rejects_unknown() {
        assert_eq!(parse(None).channel(), "process");
        assert_eq!(parse(None).lifecycle(), "manual");
    }
}
