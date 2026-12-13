// 琪露诺修改器 — 与游戏内注入脚本通信的 HTTP 客户端
// 游戏启动时会通过注入的 <script> 在 9223 端口启动一个 HTTP 服务器，
// 这里负责调用这个 HTTP 服务器读写游戏内部对象。

use std::io::{Read, Write};
use std::net::TcpStream;
use std::time::Duration;

use serde_json::Value;

pub struct CirnoClient {
    port: u16,
}

impl CirnoClient {
    pub fn new(port: u16) -> Self {
        Self { port }
    }

    pub fn port(&self) -> u16 {
        self.port
    }

    /// 发起 GET 请求，返回响应 body
    pub fn get(&self, path: &str) -> Result<String, String> {
        self.request("GET", path, None)
    }

    /// 发起 POST 请求（body 为空，参数放 query string）
    pub fn post(&self, path: &str) -> Result<String, String> {
        self.request("POST", path, None)
    }

    /// 发起 POST 请求，带 body
    pub fn post_body(&self, path: &str, body: &str) -> Result<String, String> {
        self.request("POST", path, Some(body))
    }

    /// 发起 POST 请求带 body，并解析 JSON 返回的 value 字段
    pub fn post_body_value(&self, path: &str, body: &str) -> Result<Value, String> {
        let resp = self.post_body(path, body)?;
        let v: Value = serde_json::from_str(&resp)
            .map_err(|e| format!("解析 JSON 失败: {}。body 前 200 字符: {}", e, resp.chars().take(200).collect::<String>()))?;
        if v.get("ok").and_then(|o| o.as_bool()) == Some(true) {
            Ok(v.get("value").cloned().unwrap_or(Value::Null))
        } else {
            Err(v.get("error")
                .and_then(|e| e.as_str())
                .unwrap_or("unknown error")
                .to_string())
        }
    }

    fn request(&self, method: &str, path: &str, body: Option<&str>) -> Result<String, String> {
        let host = "127.0.0.1";
        let port = self.port;

        // 用 connect_timeout 避免游戏关闭时 TCP 连接长时间挂起
        let addr: std::net::SocketAddr = format!("{}:{}", host, port)
            .parse()
            .map_err(|e| format!("解析地址失败: {}", e))?;
        let mut stream = TcpStream::connect_timeout(&addr, Duration::from_millis(800))
            .map_err(|e| format!("连接游戏失败: {}", e))?;

        // 读/写超时也压短，避免游戏关闭时阻塞太久
        stream
            .set_read_timeout(Some(Duration::from_millis(1500)))
            .map_err(|e| format!("设置读超时失败: {}", e))?;
        stream
            .set_write_timeout(Some(Duration::from_millis(1500)))
            .map_err(|e| format!("设置写超时失败: {}", e))?;

        let body_bytes = body.map(|b| b.as_bytes()).unwrap_or(&[]);
        let req = if method == "POST" && !body_bytes.is_empty() {
            format!(
                "POST {} HTTP/1.1\r\nHost: {}:{}\r\nContent-Type: text/plain\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                path, host, port, body_bytes.len()
            )
        } else {
            format!(
                "{} {} HTTP/1.1\r\nHost: {}:{}\r\nConnection: close\r\n\r\n",
                method, path, host, port
            )
        };

        stream
            .write_all(req.as_bytes())
            .map_err(|e| format!("写入失败: {}", e))?;
        if !body_bytes.is_empty() {
            stream
                .write_all(body_bytes)
                .map_err(|e| format!("写入 body 失败: {}", e))?;
        }

        let mut buf: Vec<u8> = Vec::with_capacity(8192);
        stream
            .read_to_end(&mut buf)
            .map_err(|e| format!("读取失败: {}", e))?;

        let resp = String::from_utf8_lossy(&buf).into_owned();
        let body = resp
            .split("\r\n\r\n")
            .nth(1)
            .ok_or_else(|| format!("HTTP 响应无 body 分隔。原始响应前 500 字符: {}", resp.chars().take(500).collect::<String>()))?;

        Ok(body.to_string())
    }

    /// GET 并解析 JSON 返回的 value 字段
    pub fn get_value(&self, path: &str) -> Result<Value, String> {
        let body = self.get(path)?;
        let v: Value = serde_json::from_str(&body)
            .map_err(|e| format!("解析 JSON 失败: {}。body 前 200 字符: {}", e, body.chars().take(200).collect::<String>()))?;
        if v.get("ok").and_then(|o| o.as_bool()) == Some(true) {
            Ok(v.get("value").cloned().unwrap_or(Value::Null))
        } else {
            Err(v.get("error")
                .and_then(|e| e.as_str())
                .unwrap_or("unknown error")
                .to_string())
        }
    }

    /// POST 并解析 JSON 返回的 value 字段
    pub fn post_value(&self, path: &str) -> Result<Value, String> {
        let body = self.post(path)?;
        let v: Value = serde_json::from_str(&body)
            .map_err(|e| format!("解析 JSON 失败: {}。body 前 200 字符: {}", e, body.chars().take(200).collect::<String>()))?;
        if v.get("ok").and_then(|o| o.as_bool()) == Some(true) {
            Ok(v.get("value").cloned().unwrap_or(Value::Null))
        } else {
            Err(v.get("error")
                .and_then(|e| e.as_str())
                .unwrap_or("unknown error")
                .to_string())
        }
    }
}

/// 扫描 [from, to] 范围内的端口，返回所有能成功 TCP 连接的端口
pub fn scan_ports(from: u16, to: u16) -> Vec<u16> {
    use std::net::SocketAddr;
    let mut open: Vec<u16> = Vec::new();
    for port in from..=to {
        let addr: SocketAddr = match format!("127.0.0.1:{}", port).parse() {
            Ok(a) => a,
            Err(_) => continue,
        };
        if let Ok(stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(200)) {
            drop(stream);
            open.push(port);
        }
    }
    open
}

/// 检测指定端口能否 TCP 连接
pub fn check_port(port: u16) -> bool {
    use std::net::SocketAddr;
    let addr: SocketAddr = match format!("127.0.0.1:{}", port).parse() {
        Ok(a) => a,
        Err(_) => return false,
    };
    TcpStream::connect_timeout(&addr, Duration::from_millis(500)).is_ok()
}
