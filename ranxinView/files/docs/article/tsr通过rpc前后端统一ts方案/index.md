---
title: tsr通过RPC前后端统一TS方案
date: 2025-01-01
tags: [前端, 技术]
category: article
summary: tsr通过RPC前后端统一TS方案
status: published
order: 2
---

# **轻量级桌面应用运行时技术方案**

## **1. 项目概述**

### **1.1 项目名称**

**Node-Light Runtime** (或 **tsr**)

### **1.2 核心目标**

创建一个轻量级的 JavaScript/TypeScript 运行时，用于构建桌面应用，具有以下特性：

- ✅ **极致体积**：最终应用体积 2-5MB
- ✅ **完整兼容**：100% 兼容 Node.js 内置模块 API
- ✅ **现代体验**：使用 TypeScript 和 npm 生态
- ✅ **高性能**：系统 WebView + 原生二进制执行
- ✅ **跨平台**：Windows、macOS、Linux

### **1.3 与现有方案对比**

| 方案             | 体积      | Node.js API 兼容性 | 开发体验   | 架构                          |
| ---------------- | --------- | ------------------ | ---------- | ----------------------------- |
| **Electron**     | 100-200MB | ✅ 完全兼容        | ⭐⭐⭐⭐⭐ | Chromium + Node.js            |
| **Tauri**        | 5-15MB    | ⚠️ 部分兼容        | ⭐⭐⭐⭐   | Rust + WebView                |
| **Deno compile** | 40-60MB   | ⚠️ 部分兼容        | ⭐⭐⭐⭐   | Deno 运行时                   |
| **Node-Light**   | **2-5MB** | ✅ **完全兼容**    | ⭐⭐⭐⭐⭐ | **WebView + Node.js C++模块** |

---

## **2. 核心架构设计**

### **2.1 整体架构图**

```
┌─────────────────────────────────────────────────────────────┐
│                    用户应用 (TypeScript)                    │
│  ┌───────────────────────────────────────────────────────┐  │
│  │  使用熟悉的 Node.js API                              │  │
│  │  const fs = require('fs');                           │  │
│  │  const data = await fs.promises.readFile(path);      │  │
│  └───────────────────────────────────────────────────────┘  │
├─────────────────────────────────────────────────────────────┤
│                    运行时环境 (TypeScript)                  │
│  ┌───────────────────────────────────────────────────────┐  │
│  │  模块加载器 & 代理工厂                                │  │
│  │  • 重写 require() / import()                         │  │
│  │  • 创建 Node.js 模块代理对象                         │  │
│  │  • 处理异步 API (Promise/Callback)                   │  │
│  └───────────────────────────────────────────────────────┘  │
│  ┌───────────────────────────────────────────────────────┐  │
│  │  RPC 客户端                                          │  │
│  │  • 批量请求优化                                      │  │
│  │  • 响应缓存                                          │  │
│  │  • 错误处理与重连                                    │  │
│  └───────────────────────────────────────────────────────┘  │
├─────────────────────────────────────────────────────────────┤
│                    系统 WebView (浏览器引擎)                │
│  (Windows: WebView2 / macOS: WKWebView / Linux: WebKitGTK)  │
│  提供 JavaScript 引擎 (V8/JavaScriptCore/SpiderMonkey)      │
└─────────────────────────────────────────────────────────────┘
                            ↓
┌─────────────────────────────────────────────────────────────┐
│                    宿主程序 (Rust/C++)                      │
│  ┌───────────────────────────────────────────────────────┐  │
│  │  WebSocket/HTTP RPC 服务器                           │  │
│  │  • 处理批量请求                                      │  │
│  │  • 会话管理                                          │  │
│  └───────────────────────────────────────────────────────┘  │
│  ┌───────────────────────────────────────────────────────┐  │
│  │  Node.js C++ 模块实现 (复用/重写)                     │  │
│  │  ┌─────────────────────────────────────────────────┐ │  │
│  │  │  fs: libuv 文件操作 / 系统调用                  │ │  │
│  │  │  path: 字符串处理 / 系统路径解析               │ │  │
│  │  │  http: libcurl / 系统网络库                    │ │  │
│  │  │  crypto: OpenSSL / 系统密码学API               │ │  │
│  │  │  process: 进程管理 / 环境变量                  │ │  │
│  │  └─────────────────────────────────────────────────┘ │  │
│  └───────────────────────────────────────────────────────┘  │
│  ┌───────────────────────────────────────────────────────┐  │
│  │  事件循环适配器                                      │  │
│  │  • 桥接 WebView 事件循环                            │  │
│  │  • 管理异步任务                                      │  │
│  └───────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
                            ↓
┌─────────────────────────────────────────────────────────────┐
│                    操作系统系统调用                         │
│  文件系统 | 网络 | 进程管理 | 密码学 | 等                    │
└─────────────────────────────────────────────────────────────┘
```

### **2.2 关键设计原则**

1. **API 透明性**：用户代码无需修改，直接使用 Node.js API
2. **性能优先**：C++ 模块直接执行系统调用，减少中间层
3. **体积最小**：避免打包 V8 引擎，利用系统 WebView
4. **渐进式兼容**：先实现核心模块，逐步扩展

---

## **3. 技术实现细节**

### **3.1 RPC 通信协议设计**

#### **协议定义**

```typescript
// rpc-protocol.ts
export interface RPCRequest {
  id: string; // 请求唯一标识
  module: string; // Node.js 模块名 (fs, path, http等)
  method: string; // 方法名 (readFile, writeFile等)
  args: any[]; // 参数数组
  async: boolean; // 是否异步调用
  timestamp: number; // 请求时间戳
}

export interface RPCResponse {
  id: string; // 对应请求的 ID
  result?: any; // 成功结果
  error?: string; // 错误信息
  isAsync?: boolean; // 异步响应标志
  timestamp: number; // 响应时间戳
}

export interface BatchRequest {
  type: "batch";
  requests: RPCRequest[];
}

export interface BatchResponse {
  type: "batch";
  responses: RPCResponse[];
}
```

#### **WebSocket 消息格式**

```json
// 请求消息
{
    "type": "request",
    "data": {
        "id": "req-123",
        "module": "fs",
        "method": "readFile",
        "args": ["/path/to/file.txt"],
        "async": false,
        "timestamp": 1704067200000
    }
}

// 批量请求
{
    "type": "batch",
    "data": [
        {"id": "req-1", "module": "fs", "method": "readFile", "args": ["file1.txt"]},
        {"id": "req-2", "module": "fs", "method": "readFile", "args": ["file2.txt"]}
    ]
}

// 响应消息
{
    "type": "response",
    "data": {
        "id": "req-123",
        "result": "文件内容...",
        "timestamp": 1704067201000
    }
}
```

### **3.2 前端运行时 (TypeScript)**

#### **模块代理工厂**

```typescript
// runtime/module-proxy.ts
export class ModuleProxyFactory {
  private rpcClient: RPCClient;
  private methodCache: Map<string, boolean> = new Map();

  constructor(rpcClient: RPCClient) {
    this.rpcClient = rpcClient;
  }

  // 创建 Node.js 模块代理
  createModuleProxy(moduleName: string): any {
    return new Proxy(
      {},
      {
        get: (target, methodName: string) => {
          if (methodName === "then" || methodName === Symbol.iterator) {
            return undefined;
          }

          return (...args: any[]) => {
            // 检查是否为异步方法
            const isAsync = this.isAsyncMethod(moduleName, methodName);

            // 处理回调风格
            if (
              isAsync &&
              args.length > 0 &&
              typeof args[args.length - 1] === "function"
            ) {
              const callback = args.pop();
              return this.rpcClient.callAsync(
                moduleName,
                methodName,
                args,
                callback,
              );
            }

            // 处理 Promise 风格
            return this.rpcClient.call(moduleName, methodName, args);
          };
        },
      },
    );
  }

  // 判断异步方法
  private isAsyncMethod(module: string, method: string): boolean {
    const cacheKey = `${module}.${method}`;
    if (this.methodCache.has(cacheKey)) {
      return this.methodCache.get(cacheKey)!;
    }

    // 基于 Node.js API 设计的启发式规则
    const asyncPatterns = {
      fs: ["readFile", "writeFile", "appendFile", "readdir", "stat", "unlink"],
      http: ["request", "get", "createServer"],
      crypto: ["randomBytes", "pbkdf2"],
      child_process: ["exec", "execFile", "spawn"],
      stream: ["pipe", "write", "end"],
    };

    const isAsync = asyncPatterns[module]?.includes(method) || false;
    this.methodCache.set(cacheKey, isAsync);
    return isAsync;
  }
}
```

#### **RPC 客户端**

```typescript
// runtime/rpc-client.ts
export class RPCClient {
  private ws: WebSocket | null = null;
  private pendingRequests: Map<string, PendingRequest> = new Map();
  private batchQueue: RPCRequest[] = [];
  private batchSize = 10;
  private cache: Map<string, CacheEntry> = new Map();
  private reconnectAttempts = 0;

  constructor(private url: string = "ws://localhost:8080") {
    this.connect();
  }

  private connect() {
    try {
      this.ws = new WebSocket(this.url);

      this.ws.onopen = () => {
        console.log("RPC connected");
        this.reconnectAttempts = 0;
        this.flushBatch();
      };

      this.ws.onmessage = (event) => this.handleMessage(event);
      this.ws.onclose = () => this.handleDisconnect();
      this.ws.onerror = (error) => console.error("RPC error:", error);
    } catch (error) {
      console.error("Failed to create WebSocket:", error);
    }
  }

  // 调用 Node.js 模块方法
  async call(module: string, method: string, args: any[]): Promise<any> {
    // 检查缓存
    const cacheKey = this.getCacheKey(module, method, args);
    const cached = this.cache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < 60000) {
      return cached.value;
    }

    return new Promise((resolve, reject) => {
      const id = this.generateId();
      const request: RPCRequest = {
        id,
        module,
        method,
        args,
        async: false,
        timestamp: Date.now(),
      };

      this.pendingRequests.set(id, { resolve, reject });

      // 批量处理
      this.batchQueue.push(request);
      if (this.batchQueue.length >= this.batchSize) {
        this.flushBatch();
      }

      // 超时处理
      setTimeout(() => {
        if (this.pendingRequests.has(id)) {
          this.pendingRequests.delete(id);
          reject(new Error(`RPC timeout for ${module}.${method}`));
        }
      }, 5000);
    });
  }

  // 异步调用（带回调）
  async callAsync(
    module: string,
    method: string,
    args: any[],
    callback: Function,
  ): Promise<void> {
    const id = this.generateId();
    const request: RPCRequest = {
      id,
      module,
      method,
      args,
      async: true,
      timestamp: Date.now(),
    };

    this.pendingRequests.set(id, {
      resolve: (result: any) => callback(null, result),
      reject: (error: any) => callback(error),
    });

    this.batchQueue.push(request);
    if (this.batchQueue.length >= this.batchSize) {
      this.flushBatch();
    }
  }

  // 批量发送
  private flushBatch() {
    if (
      this.batchQueue.length === 0 ||
      !this.ws ||
      this.ws.readyState !== WebSocket.OPEN
    ) {
      return;
    }

    const batch = [...this.batchQueue];
    this.batchQueue = [];

    const message = {
      type: "batch",
      data: batch,
    };

    this.ws.send(JSON.stringify(message));
  }

  // 处理响应
  private handleMessage(event: MessageEvent) {
    try {
      const message = JSON.parse(event.data);

      if (message.type === "batch") {
        this.handleBatchResponse(message.data);
      } else if (message.type === "response") {
        this.handleSingleResponse(message.data);
      }
    } catch (error) {
      console.error("Failed to parse RPC response:", error);
    }
  }

  private handleBatchResponse(responses: RPCResponse[]) {
    responses.forEach((response) => this.handleSingleResponse(response));
  }

  private handleSingleResponse(response: RPCResponse) {
    const pending = this.pendingRequests.get(response.id);
    if (!pending) return;

    this.pendingRequests.delete(response.id);

    if (response.error) {
      pending.reject(new Error(response.error));
    } else {
      // 缓存结果
      this.setCache(response.id, response.result);
      pending.resolve(response.result);
    }
  }

  private handleDisconnect() {
    console.log("RPC disconnected");
    this.scheduleReconnect();
  }

  private scheduleReconnect() {
    if (this.reconnectAttempts >= 5) {
      console.error("Max reconnection attempts reached");
      return;
    }

    this.reconnectAttempts++;
    const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000);

    setTimeout(() => {
      this.connect();
    }, delay);
  }

  private getCacheKey(module: string, method: string, args: any[]): string {
    return `${module}.${method}:${JSON.stringify(args)}`;
  }

  private setCache(key: string, value: any, ttl: number = 60000) {
    this.cache.set(key, { value, timestamp: Date.now() });
    setTimeout(() => this.cache.delete(key), ttl);
  }

  private generateId(): string {
    return Math.random().toString(36).substr(2, 9);
  }
}

interface PendingRequest {
  resolve: Function;
  reject: Function;
}

interface CacheEntry {
  value: any;
  timestamp: number;
}
```

#### **全局环境注入**

```typescript
// runtime/node-environment.ts
export function injectNodeEnvironment(rpcClient: RPCClient): void {
  const proxyFactory = new ModuleProxyFactory(rpcClient);

  // 重写 require
  const originalRequire = (window as any).require || require;
  (window as any).require = function (moduleName: string) {
    // Node.js 内置模块列表
    const builtins = [
      "fs",
      "path",
      "http",
      "https",
      "crypto",
      "child_process",
      "util",
      "events",
      "stream",
      "net",
      "tls",
      "dgram",
      "dns",
      "readline",
      "repl",
      "cluster",
      "worker_threads",
      "zlib",
      "os",
      "perf_hooks",
      "async_hooks",
      "v8",
      "inspector",
      "module",
      "process",
      "url",
      "querystring",
      "assert",
      "buffer",
      "string_decoder",
    ];

    if (builtins.includes(moduleName)) {
      return proxyFactory.createModuleProxy(moduleName);
    }

    // npm 包通过原始 require 加载
    // 注意：如果 npm 包依赖内置模块，需要先处理依赖
    return originalRequire(moduleName);
  };

  // 注入全局对象
  (window as any).process = {
    env: proxyFactory.createModuleProxy("process").env,
    argv: proxyFactory.createModuleProxy("process").argv,
    exit: proxyFactory.createModuleProxy("process").exit,
    nextTick: proxyFactory.createModuleProxy("process").nextTick,
    cwd: proxyFactory.createModuleProxy("process").cwd,
    chdir: proxyFactory.createModuleProxy("process").chdir,
    pid: proxyFactory.createModuleProxy("process").pid,
    version: process.version,
    platform: process.platform,
  };

  (window as any).global = window;
  (window as any).Buffer = proxyFactory.createModuleProxy("buffer").Buffer;

  // 注入 __dirname, __filename
  (window as any).__dirname = ".";
  (window as any).__filename = "main.js";
}
```

### **3.3 宿主程序 (Rust)**

#### **RPC 服务器**

```rust
// host/src/rpc_server.rs
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use tokio::sync::mpsc;
use warp::ws::{Message, WebSocket};
use warp::Filter;
use serde_json::{Value, json};
use futures::{SinkExt, StreamExt};

pub struct RPCServer {
    handlers: Arc<Mutex<HashMap<String, Box<dyn Fn(Value) -> Result<Value, String> + Send + Sync>>>>,
}

impl RPCServer {
    pub fn new() -> Self {
        let handlers = Arc::new(Mutex::new(HashMap::new()));

        // 注册 Node.js 模块处理器
        Self::register_fs_handlers(&handlers);
        Self::register_path_handlers(&handlers);
        Self::register_process_handlers(&handlers);
        Self::register_http_handlers(&handlers);

        RPCServer { handlers }
    }

    pub async fn start(&self, port: u16) {
        let handlers = self.handlers.clone();

        let ws_route = warp::path("ws")
            .and(warp::ws())
            .map(move |ws: warp::ws::Ws| {
                let handlers = handlers.clone();
                ws.on_upgrade(move |socket| Self::handle_connection(socket, handlers))
            });

        warp::serve(ws_route)
            .run(([127, 0, 0, 1], port))
            .await;
    }

    async fn handle_connection(
        websocket: WebSocket,
        handlers: Arc<Mutex<HashMap<String, Box<dyn Fn(Value) -> Result<Value, String> + Send + Sync>>>>,
    ) {
        let (mut tx, mut rx) = websocket.split();

        while let Some(message) = rx.next().await {
            match message {
                Ok(msg) => {
                    if let Ok(text) = msg.to_str() {
                        if let Ok(parsed) = serde_json::from_str::<Value>(text) {
                            let response = Self::handle_message(parsed, &handlers).await;

                            if let Ok(response_json) = serde_json::to_string(&response) {
                                let _ = tx.send(Message::text(response_json)).await;
                            }
                        }
                    }
                }
                Err(e) => {
                    eprintln!("WebSocket error: {}", e);
                    break;
                }
            }
        }
    }

    async fn handle_message(
        message: Value,
        handlers: &Arc<Mutex<HashMap<String, Box<dyn Fn(Value) -> Result<Value, String> + Send + Sync>>>>,
    ) -> Value {
        let message_type = message["type"].as_str().unwrap_or("");

        match message_type {
            "batch" => {
                let requests = message["data"].as_array().unwrap_or(&vec![]);
                let mut responses = Vec::new();

                for request in requests {
                    let response = Self::handle_single_request(request, handlers).await;
                    responses.push(response);
                }

                json!({
                    "type": "batch",
                    "data": responses
                })
            }
            "request" => {
                let response = Self::handle_single_request(&message["data"], handlers).await;
                json!({
                    "type": "response",
                    "data": response
                })
            }
            _ => {
                json!({
                    "type": "error",
                    "message": "Unknown message type"
                })
            }
        }
    }

    async fn handle_single_request(
        request: &Value,
        handlers: &Arc<Mutex<HashMap<String, Box<dyn Fn(Value) -> Result<Value, String> + Send + Sync>>>>,
    ) -> Value {
        let id = request["id"].as_str().unwrap_or("");
        let module = request["module"].as_str().unwrap_or("");
        let method = request["method"].as_str().unwrap_or("");
        let args = request["args"].clone();

        let key = format!("{}.{}", module, method);

        let handlers_guard = handlers.lock().unwrap();
        let handler = handlers_guard.get(&key);

        match handler {
            Some(handler) => {
                match handler(args) {
                    Ok(result) => json!({
                        "id": id,
                        "result": result,
                        "timestamp": chrono::Utc::now().timestamp_millis()
                    }),
                    Err(error) => json!({
                        "id": id,
                        "error": error,
                        "timestamp": chrono::Utc::now().timestamp_millis()
                    })
                }
            }
            None => json!({
                "id": id,
                "error": format!("Method not found: {}", key),
                "timestamp": chrono::Utc::now().timestamp_millis()
            })
        }
    }

    // 注册文件系统处理器
    fn register_fs_handlers(handlers: &Arc<Mutex<HashMap<String, Box<dyn Fn(Value) -> Result<Value, String> + Send + Sync>>>>) {
        let mut handlers_guard = handlers.lock().unwrap();

        // fs.readFile
        handlers_guard.insert("fs.readFile".to_string(), Box::new(|args| {
            let path = args["path"].as_str().ok_or("Missing path")?;
            let encoding = args.get("encoding").and_then(|v| v.as_str()).unwrap_or("utf8");

            let content = std::fs::read_to_string(path)
                .map_err(|e| format!("fs.readFile failed: {}", e))?;

            Ok(json!({ "data": content }))
        }));

        // fs.writeFile
        handlers_guard.insert("fs.writeFile".to_string(), Box::new(|args| {
            let path = args["path"].as_str().ok_or("Missing path")?;
            let data = args["data"].as_str().ok_or("Missing data")?;

            std::fs::write(path, data)
                .map_err(|e| format!("fs.writeFile failed: {}", e))?;

            Ok(json!({ "success": true }))
        }));

        // fs.promises.readFile
        handlers_guard.insert("fs.promises.readFile".to_string(), Box::new(|args| {
            let path = args["path"].as_str().ok_or("Missing path")?;

            let content = std::fs::read_to_string(path)
                .map_err(|e| format!("fs.promises.readFile failed: {}", e))?;

            Ok(json!({ "data": content }))
        }));
    }

    // 注册路径处理器
    fn register_path_handlers(handlers: &Arc<Mutex<HashMap<String, Box<dyn Fn(Value) -> Result<Value, String> + Send + Sync>>>>) {
        let mut handlers_guard = handlers.lock().unwrap();

        // path.join
        handlers_guard.insert("path.join".to_string(), Box::new(|args| {
            let paths: Vec<String> = args["paths"]
                .as_array()
                .ok_or("Missing paths")?
                .iter()
                .filter_map(|v| v.as_str())
                .map(String::from)
                .collect();

            if paths.is_empty() {
                return Ok(json!({ "result": "" }));
            }

            let mut result = paths[0].clone();
            for path in paths.iter().skip(1) {
                if result.ends_with('/') || path.starts_with('/') {
                    result.push_str(path);
                } else {
                    result.push('/');
                    result.push_str(path);
                }
            }

            Ok(json!({ "result": result }))
        }));

        // path.dirname
        handlers_guard.insert("path.dirname".to_string(), Box::new(|args| {
            let path = args["path"].as_str().ok_or("Missing path")?;

            if let Some(last_slash) = path.rfind('/') {
                Ok(json!({ "result": &path[..last_slash] }))
            } else {
                Ok(json!({ "result": "." }))
            }
        }));
    }

    // 注册进程处理器
    fn register_process_handlers(handlers: &Arc<Mutex<HashMap<String, Box<dyn Fn(Value) -> Result<Value, String> + Send + Sync>>>>) {
        let mut handlers_guard = handlers.lock().unwrap();

        // process.exit
        handlers_guard.insert("process.exit".to_string(), Box::new(|args| {
            let code = args.get("code").and_then(|v| v.as_u64()).unwrap_or(0) as i32;
            std::process::exit(code);
        }));

        // process.env.get
        handlers_guard.insert("process.env.get".to_string(), Box::new(|args| {
            let key = args["key"].as_str().ok_or("Missing key")?;
            let value = std::env::var(key).unwrap_or_default();
            Ok(json!({ "value": value }))
        }));

        // process.cwd
        handlers_guard.insert("process.cwd".to_string(), Box::new(|_args| {
            let cwd = std::env::current_dir()
                .map_err(|e| format!("Failed to get cwd: {}", e))?
                .to_string_lossy()
                .to_string();
            Ok(json!({ "result": cwd }))
        }));
    }

    // 注册 HTTP 处理器
    fn register_http_handlers(handlers: &Arc<Mutex<HashMap<String, Box<dyn Fn(Value) -> Result<Value, String> + Send + Sync>>>>) {
        let mut handlers_guard = handlers.lock().unwrap();

        // http.request (简化版，使用 reqwest)
        handlers_guard.insert("http.request".to_string(), Box::new(|args| {
            let url = args["url"].as_str().ok_or("Missing URL")?;
            let method = args.get("method").and_then(|v| v.as_str()).unwrap_or("GET");

            // 使用 reqwest 库进行 HTTP 请求
            // 这里需要在 Cargo.toml 中添加 reqwest = { version = "0.11", features = ["blocking"] }
            let client = reqwest::blocking::Client::new();
            let response = match method {
                "POST" => client.post(url).send(),
                "PUT" => client.put(url).send(),
                "DELETE" => client.delete(url).send(),
                _ => client.get(url).send(),
            };

            let response = response.map_err(|e| format!("HTTP request failed: {}", e))?;

            let status = response.status().as_u16();
            let body = response.text().map_err(|e| format!("Failed to read response: {}", e))?;

            Ok(json!({
                "status": status,
                "body": body
            }))
        }));
    }
}
```

#### **主程序**

```rust
// host/src/main.rs
mod rpc_server;

use rpc_server::RPCServer;
use std::thread;
use std::time::Duration;

#[tokio::main]
async fn main() {
    println!("Starting Node-Light Runtime Host...");

    // 创建 RPC 服务器
    let rpc_server = RPCServer::new();

    // 启动 WebSocket 服务器
    println!("Starting WebSocket server on port 8080...");
    rpc_server.start(8080).await;

    // 启动 WebView (简化版，实际需要使用平台特定的 WebView 库)
    start_webview();
}

fn start_webview() {
    // 这里需要根据平台使用相应的 WebView 库
    // Windows: webview2
    // macOS: webkit
    // Linux: webkitgtk

    // 简化的启动命令
    #[cfg(target_os = "windows")]
    {
        use std::process::Command;
        let _ = Command::new("cmd")
            .args(&["/c", "start", "http://localhost:8080"])
            .spawn();
    }

    #[cfg(target_os = "macos")]
    {
        use std::process::Command;
        let _ = Command::new("open")
            .arg("http://localhost:8080")
            .spawn();
    }

    #[cfg(target_os = "linux")]
    {
        use std::process::Command;
        let _ = Command::new("xdg-open")
            .arg("http://localhost:8080")
            .spawn();
    }
}
```

### **3.4 构建工具**

#### **依赖分析器**

```typescript
// build-tools/analyze-deps.ts
import * as fs from "fs";
import * as path from "path";

export interface AnalysisResult {
  builtins: Set<string>;
  nativeModules: Set<string>;
  externalModules: Set<string>;
  polyfills: string[];
}

export class DependencyAnalyzer {
  analyze(projectRoot: string): AnalysisResult {
    const packageJsonPath = path.join(projectRoot, "package.json");

    if (!fs.existsSync(packageJsonPath)) {
      throw new Error("package.json not found");
    }

    const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, "utf8"));
    const deps = {
      ...packageJson.dependencies,
      ...packageJson.devDependencies,
    };

    const result: AnalysisResult = {
      builtins: new Set(),
      nativeModules: new Set(),
      externalModules: new Set(),
      polyfills: [],
    };

    const nodeModulesPath = path.join(projectRoot, "node_modules");

    // 分析直接依赖
    for (const [depName, depVersion] of Object.entries(deps)) {
      this.analyzeDependency(depName, nodeModulesPath, result);
    }

    // 生成 polyfill 列表
    result.polyfills = this.generatePolyfills(result);

    return result;
  }

  private analyzeDependency(
    depName: string,
    nodeModulesPath: string,
    result: AnalysisResult,
  ): void {
    const depPath = path.join(nodeModulesPath, depName);

    if (!fs.existsSync(depPath)) {
      return;
    }

    const packageJsonPath = path.join(depPath, "package.json");
    if (!fs.existsSync(packageJsonPath)) {
      return;
    }

    const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, "utf8"));

    // 检查是否依赖 Node.js 内置模块
    const deps = packageJson.dependencies || {};
    for (const dep of Object.keys(deps)) {
      if (this.isNodeBuiltin(dep)) {
        result.builtins.add(dep);
      }

      if (this.isNativeModule(dep)) {
        result.nativeModules.add(dep);
      }

      // 递归分析子依赖
      this.analyzeDependency(dep, nodeModulesPath, result);
    }

    // 检查是否是原生模块
    if (this.isNativeModule(depName)) {
      result.nativeModules.add(depName);
    }
  }

  private isNodeBuiltin(moduleName: string): boolean {
    const builtins = [
      "fs",
      "path",
      "http",
      "https",
      "crypto",
      "child_process",
      "util",
      "events",
      "stream",
      "net",
      "tls",
      "dgram",
      "dns",
      "readline",
      "repl",
      "cluster",
      "worker_threads",
      "zlib",
      "os",
      "perf_hooks",
      "async_hooks",
      "v8",
      "inspector",
      "module",
      "process",
      "url",
      "querystring",
      "assert",
      "buffer",
      "string_decoder",
    ];
    return builtins.includes(moduleName);
  }

  private isNativeModule(moduleName: string): boolean {
    const nativeModules = [
      "node-gyp-build",
      "bcrypt",
      "sqlite3",
      "sharp",
      "canvas",
      "argon2",
      "sqlite3",
      "bcrypt",
    ];
    return nativeModules.includes(moduleName);
  }

  private generatePolyfills(result: AnalysisResult): string[] {
    const polyfills = [];

    if (result.builtins.has("fs")) {
      polyfills.push("fs");
    }

    if (result.builtins.has("path")) {
      polyfills.push("path");
    }

    if (result.builtins.has("http")) {
      polyfills.push("http");
    }

    // 根据需要添加更多 polyfill
    return polyfills;
  }
}
```

#### **桥接代码生成器**

```typescript
// build-tools/generate-bridge.ts
import * as fs from 'fs';
import * as path from 'path';

export function generateRustBridge(analysis: AnalysisResult): string {
    let rustCode = `// Auto-generated Node.js bridge
// Generated by Node-Light Runtime Builder
// Timestamp: ${new Date().toISOString()}

use std::collections::HashMap;
use serde_json::{Value, json};

pub struct NodeModuleBridge {
    handlers: HashMap<String, Box<dyn Fn(Value) -> Result<Value, String> + Send + Sync>>,
}

impl NodeModuleBridge {
    pub fn new() -> Self {
        let mut handlers = HashMap::new();

`;

    // 为每个内置模块生成处理器
    analysis.builtins.forEach(builtin => {
        rustCode += `        // ${builtin} module handlers
        handlers.insert("${builtin}.readFile".to_string(), Box::new(|args| {
            let path = args["path"].as_str().ok_or("Missing path")?;
            let content = std::fs::read_to_string(path)
                .map_err(|e| format!("${}.readFile failed: {}", "${builtin}", e))?;
            Ok(json!({ "data": content }))
        }));

        handlers.insert("${builtin}.writeFile".to_string(), Box::new(|args| {
            let path = args["path"].as_str().ok_or("Missing path")?;
            let data = args["data"].as_str().ok_or("Missing data")?;
            std::fs::write(path, data)
                .map_err(|e| format!("${}.writeFile failed: {}", "${builtin}", e))?;
            Ok(json!({ "success": true }))
        }));

`;
    });

    rustCode += `        NodeModuleBridge { handlers }
    }

    pub fn handle(&self, module: &str, method: &str, args: Value) -> Result<Value, String> {
        let key = format!("{}.{}", module, method);
        if let Some(handler) = self.handlers.get(&key) {
            handler(args)
        } else {
            Err(format!("Method not found: {}.{}", module, method))
        }
    }
}
`;

    return rustCode;
}

export function generateTypeScriptPolyfills(analysis: AnalysisResult): string {
    let tsCode = `// Auto-generated Node.js polyfills
// Generated by Node-Light Runtime Builder
// Timestamp: ${new Date().toISOString()}

import { RPCClient } from './rpc-client';

const rpcClient = new RPCClient('ws://localhost:8080');

`;

    // 生成 fs polyfill
    if (analysis.builtins.has('fs')) {
        tsCode += `// fs module polyfill
export const fs = {
    readFile: async (path: string, options?: { encoding?: string }): Promise<string> => {
        const result = await rpcClient.call('fs', 'readFile', [{ path }]);
        return result.data;
    },

    writeFile: async (path: string, data: string): Promise<void> => {
        await rpcClient.call('fs', 'writeFile', [{ path, data }]);
    },

    // 简化版本，实际需要实现更多方法
    readFileSync: (path: string): string => {
        // 同步版本需要特殊处理，这里返回 Promise
        throw new Error('readFileSync not implemented. Use readFile instead.');
    },

    writeFileSync: (path: string, data: string): void => {
        // 同步版本需要特殊处理
        throw new Error('writeFileSync not implemented. Use writeFile instead.');
    }
};

// fs.promises polyfill
fs.promises = {
    readFile: fs.readFile,
    writeFile: fs.writeFile
};

`;
    }

    // 生成 path polyfill
    if (analysis.builtins.has('path')) {
        tsCode += `// path module polyfill
export const path = {
    join: (...paths: string[]): string => {
        // 简单实现，复杂情况走 RPC
        return paths.join('/').replace(/\\/+/g, '/');
    },

    dirname: (p: string): string => {
        const lastSlash = p.lastIndexOf('/');
        return lastSlash === -1 ? '.' : p.substring(0, lastSlash);
    },

    basename: (p: string, ext?: string): string => {
        const base = p.substring(p.lastIndexOf('/') + 1);
        if (ext && base.endsWith(ext)) {
            return base.substring(0, base.length - ext.length);
        }
        return base;
    },

    extname: (p: string): string => {
        const lastDot = p.lastIndexOf('.');
        const lastSlash = p.lastIndexOf('/');
        if (lastDot > lastSlash) {
            return p.substring(lastDot);
        }
        return '';
    },

    normalize: (p: string): string => {
        return p.replace(/\\/g, '/').replace(/\/+/g, '/');
    }
};

`;
    }

    // 生成 process polyfill
    tsCode += `// process module polyfill
export const process = {
    env: new Proxy({}, {
        get(target, prop: string) {
            return rpcClient.call('process.env', 'get', [{ key: prop }]);
        },
        set(target, prop: string, value: string) {
            return rpcClient.call('process.env', 'set', [{ key: prop, value }]);
        }
    }),

    argv: ['node', 'main.js'],

    exit: (code?: number): never => {
        rpcClient.call('process', 'exit', [{ code }]);
        throw new Error('Process.exit called');
    },

    cwd: (): string => {
        return rpcClient.call('process', 'cwd', []);
    },

    chdir: (directory: string): void => {
        rpcClient.call('process', 'chdir', [{ directory }]);
    }
};

`;

    return tsCode;
}
```

---

## **4. 开发流程**

### **4.1 项目结构**

```
ts-runtime/
├── docs/                    # 文档目录
│   ├── architecture.md      # 架构设计文档
│   ├── api-reference.md     # API 参考文档
│   ├── performance.md       # 性能优化文档
│   └── examples/            # 示例文档
├── host/                    # 宿主程序 (Rust)
│   ├── src/
│   │   ├── main.rs          # 主入口
│   │   ├── rpc_server.rs    # RPC 服务器
│   │   ├── ipc_server.rs    # IPC 服务器
│   │   ├── binary_protocol.rs # 二进制协议实现
│   │   ├── modules/         # Node.js 模块实现
│   │   │   ├── fs.rs        # 文件系统模块
│   │   │   ├── path.rs      # 路径处理模块
│   │   │   ├── process.rs   # 进程模块
│   │   │   ├── http.rs      # HTTP 模块
│   │   │   └── crypto.rs    # 加密模块
│   │   └── utils/           # 工具函数
│   │       ├── serialization.rs # 序列化工具
│   │       └── performance.rs # 性能工具
│   ├── Cargo.toml           # Rust 依赖配置
│   └── Cargo.lock           # 依赖锁定文件
├── runtime/                 # 运行时 (TypeScript)
│   ├── src/
│   │   ├── index.ts         # 主入口
│   │   ├── comms/           # 通信模块
│   │   │   ├── index.ts     # 通信管理器
│   │   │   ├── rpc-client.ts # RPC 客户端
│   │   │   ├── ipc-client.ts # IPC 客户端
│   │   │   ├── binary-client.ts # 二进制客户端
│   │   │   └── direct-call.ts # 直接调用实现
│   │   ├── module-proxy.ts  # 模块代理工厂
│   │   ├── node-environment.ts # Node.js 环境注入
│   │   ├── cache/           # 缓存模块
│   │   │   ├── memory-cache.ts # 内存缓存
│   │   │   └── disk-cache.ts # 磁盘缓存
│   │   └── utils/           # 工具函数
│   │       ├── serialization.ts # 序列化工具
│   │       └── performance.ts # 性能工具
│   ├── tsconfig.json        # TypeScript 配置
│   ├── package.json         # npm 依赖配置
│   └── package-lock.json    # 依赖锁定文件
├── build-tools/             # 构建工具
│   ├── src/
│   │   ├── index.ts         # 构建工具入口
│   │   ├── analyze-deps.ts  # 依赖分析器
│   │   ├── generate-bridge.ts # 桥接代码生成器
│   │   ├── compile.ts       # 编译工具
│   │   ├── bundle.ts        # 打包工具
│   │   └── optimize.ts      # 优化工具
│   ├── package.json         # 构建工具依赖
│   └── tsconfig.json        # TypeScript 配置
├── examples/                # 示例应用
│   ├── basic-app/           # 基础应用
│   │   ├── src/
│   │   ├── package.json
│   │   └── tsconfig.json
│   ├── file-manager/        # 文件管理器
│   │   ├── src/
│   │   ├── package.json
│   │   └── tsconfig.json
│   ├── api-client/          # API 客户端
│   │   ├── src/
│   │   ├── package.json
│   │   └── tsconfig.json
│   └── performance-test/    # 性能测试应用
│       ├── src/
│       ├── package.json
│       └── tsconfig.json
├── tests/                   # 测试目录
│   ├── unit/                # 单元测试
│   ├── integration/         # 集成测试
│   └── performance/         # 性能测试
├── scripts/                 # 脚本目录
│   ├── build.sh             # 构建脚本
│   ├── test.sh              # 测试脚本
│   └── release.sh           # 发布脚本
├── package.json             # 根目录依赖配置
├── tsconfig.json            # 根目录 TypeScript 配置
├── README.md                # 项目说明文档
└── LICENSE                  # 许可证文件
```

### **4.2 开发步骤**

#### **步骤1：初始化项目**

```bash
# 创建项目
mkdir node-light-runtime
cd node-light-runtime

# 初始化 Rust 宿主
cargo new host
cd host
cargo add tokio warp serde_json futures reqwest
cd ..

# 初始化 TypeScript 运行时
mkdir runtime
cd runtime
npm init -y
npm install typescript @types/node
npm install -D @types/websocket ws
cd ..
```

#### **步骤2：实现多层通信**

1. **核心层**：实现直接调用 + 代码注入
2. **常用层**：实现 IPC + 二进制协议
3. **扩展层**：实现 WebSocket RPC
4. **通信管理器**：实现智能通信方式选择

#### **步骤3：实现核心模块**

1. **fs 模块**：文件读写操作
2. **path 模块**：路径处理
3. **process 模块**：进程信息
4. **http 模块**：网络请求
5. **crypto 模块**：加密功能

#### **步骤4：构建工具**

1. **依赖分析**：扫描 package.json，生成依赖图
2. **代码生成**：自动生成 Rust 和 TypeScript 桥接代码
3. **编译工具**：编译 TypeScript 代码
4. **打包工具**：构建最终应用
5. **优化工具**：性能分析和优化

#### **步骤5：测试和优化**

1. **单元测试**：测试各个模块功能
2. **性能测试**：基准测试不同通信方式的性能
3. **兼容性测试**：测试 npm 包兼容性
4. **集成测试**：测试整个系统的集成
5. **压力测试**：测试系统在高负载下的表现

### **4.3 示例应用**

#### **基础文件操作示例**

```typescript
// examples/basic-app/main.ts
const fs = require("fs");
const path = require("path");

async function main() {
  try {
    // 读取文件
    const content = await fs.promises.readFile("./config.json", "utf8");
    const config = JSON.parse(content);

    // 处理数据
    const result = processData(config);

    // 写入结果
    await fs.promises.writeFile(
      "./output.json",
      JSON.stringify(result, null, 2),
    );

    console.log("Success!");

    // 使用 path 模块
    const filePath = path.join(__dirname, "output.json");
    console.log("File path:", filePath);
  } catch (error) {
    console.error("Error:", error);
  }
}

function processData(data: any): any {
  // 处理逻辑
  return data;
}

// 启动应用
main();
```

#### **React 应用示例**

```typescript
// examples/react-app/main.tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';

// React 应用在 WebView 中运行
const root = ReactDOM.createRoot(
    document.getElementById('root') as HTMLElement
);

root.render(
    <React.StrictMode>
        <App />
    </React.StrictMode>
);

// 后端文件操作
const fs = require('fs');

// 组件中可以调用 Node.js API
function saveData(data: any) {
    fs.promises.writeFile('./data.json', JSON.stringify(data));
}
```

---

## **5. 高效通信方案**

### **5.1 通信方式对比**

| 方案 | 延迟 | 吞吐量 | 实现复杂度 | 跨平台性 | 适用场景 |
|------|------|--------|------------|----------|----------|
| WebSocket + JSON | 高 | 中 | 低 | 高 | 跨网络通信 |
| IPC + JSON | 中 | 高 | 中 | 中 | 进程间通信 |
| IPC + 二进制协议 | 低 | 高 | 中 | 中 | 高频 API 调用 |
| 直接调用 + 代码注入 | 极低 | 极高 | 高 | 低 | 性能关键路径 |
| 内存映射文件 | 极低 | 极高 | 高 | 中 | 大数据传输 |

### **5.2 多层通信架构**

#### **核心层：直接调用 + 代码注入**

```typescript
// runtime/comms/direct-call.ts
export class DirectCall {
  private nativeModules: Map<string, any> = new Map();

  constructor() {
    // 初始化原生模块绑定
    this.initNativeModules();
  }

  async execute(module: string, method: string, args: any[]): Promise<any> {
    const nativeModule = this.nativeModules.get(module);
    if (!nativeModule || !nativeModule[method]) {
      throw new Error(`Method not found: ${module}.${method}`);
    }

    // 直接调用原生实现
    return nativeModule[method](...args);
  }

  private initNativeModules() {
    // 绑定原生模块实现
    // 这里需要根据宿主程序的实现方式进行绑定
    // 例如通过 FFI、N-API 等方式
  }
}
```

#### **常用层：IPC + 二进制协议**

```typescript
// runtime/comms/ipc-client.ts
import * as net from 'net';
import msgpack from 'msgpack-lite';

export class IPCClient {
  private socket: net.Socket;
  private pendingRequests: Map<number, PendingRequest> = new Map();
  private nextId = 1;

  constructor() {
    this.socket = net.createConnection({
      path: '/tmp/node-light.sock' // Unix 域套接字路径
      // 或 port: 8080 对于 TCP
    });

    this.socket.on('data', (data) => {
      this.handleResponse(data);
    });
  }

  async call(module: string, method: string, args: any[]): Promise<any> {
    const id = this.nextId++;
    const request = {
      id,
      module,
      method,
      args
    };

    return new Promise((resolve, reject) => {
      this.pendingRequests.set(id, { resolve, reject });
      
      // 使用 MessagePack 序列化
      const buffer = msgpack.encode(request);
      this.socket.write(buffer);
    });
  }

  private handleResponse(data: Buffer) {
    try {
      const response = msgpack.decode(data);
      const { id, result, error } = response;
      
      const pending = this.pendingRequests.get(id);
      if (pending) {
        this.pendingRequests.delete(id);
        if (error) {
          pending.reject(new Error(error));
        } else {
          pending.resolve(result);
        }
      }
    } catch (error) {
      console.error('Failed to decode binary response:', error);
    }
  }
}
```

#### **通信管理器**

```typescript
// runtime/comms/index.ts
export class CommsManager {
  private rpcClient: RPCClient;
  private ipcClient: IPCClient;
  private binaryClient: BinaryClient;
  private directCall: DirectCall;

  constructor() {
    this.rpcClient = new RPCClient();
    this.ipcClient = new IPCClient();
    this.binaryClient = new BinaryClient();
    this.directCall = new DirectCall();
  }

  // 根据调用特性选择通信方式
  async call(module: string, method: string, args: any[]): Promise<any> {
    // 对于高频、小数据量调用，使用直接调用
    if (this.isHotPath(module, method)) {
      return this.directCall.execute(module, method, args);
    }

    // 对于中等频率调用，使用 IPC + 二进制协议
    if (this.isMediumPath(module, method)) {
      return this.binaryClient.call(module, method, args);
    }

    // 其他情况使用 RPC
    return this.rpcClient.call(module, method, args);
  }

  private isHotPath(module: string, method: string): boolean {
    // 判断是否为高频调用路径
    const hotPaths = {
      'path': ['join', 'dirname', 'basename'],
      'url': ['parse', 'format'],
      'util': ['inspect']
    };
    return hotPaths[module]?.includes(method) || false;
  }

  private isMediumPath(module: string, method: string): boolean {
    // 判断是否为中等频率调用路径
    const mediumPaths = {
      'fs': ['readFile', 'writeFile'],
      'http': ['request', 'get'],
      'crypto': ['randomBytes']
    };
    return mediumPaths[module]?.includes(method) || false;
  }
}
```

### **5.3 宿主程序 IPC 服务器**

```rust
// host/src/ipc_server.rs
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use tokio::net::UnixListener;
use tokio::net::UnixStream;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use serde_json::{Value, json};

pub struct IPCServer {
    handlers: Arc<Mutex<HashMap<String, Box<dyn Fn(Value) -> Result<Value, String> + Send + Sync>>>>,
}

impl IPCServer {
    pub fn new() -> Self {
        let handlers = Arc::new(Mutex::new(HashMap::new()));

        // 注册 Node.js 模块处理器
        Self::register_fs_handlers(&handlers);
        Self::register_path_handlers(&handlers);
        Self::register_process_handlers(&handlers);

        IPCServer { handlers }
    }

    pub async fn start(&self, path: &str) {
        let listener = UnixListener::bind(path).expect("Failed to bind IPC socket");
        let handlers = self.handlers.clone();

        loop {
            let (stream, _) = listener.accept().await.expect("Failed to accept connection");
            let handlers = handlers.clone();
            
            tokio::spawn(async move {
                Self::handle_connection(stream, handlers).await;
            });
        }
    }

    async fn handle_connection(
        mut stream: UnixStream,
        handlers: Arc<Mutex<HashMap<String, Box<dyn Fn(Value) -> Result<Value, String> + Send + Sync>>>>,
    ) {
        let mut buffer = vec![0; 4096];

        while let Ok(n) = stream.read(&mut buffer).await {
            if n == 0 {
                break;
            }

            let data = &buffer[..n];
            // 处理请求...
            let response = Self::handle_message(data, &handlers).await;
            
            stream.write_all(&response).await.expect("Failed to write response");
        }
    }

    async fn handle_message(
        data: &[u8],
        handlers: &Arc<Mutex<HashMap<String, Box<dyn Fn(Value) -> Result<Value, String> + Send + Sync>>>>,
    ) -> Vec<u8> {
        // 解析请求并处理...
        Vec::new()
    }
}
```

## **6. 性能优化策略**

### **6.1 多层通信优化**

1. **批量请求**：减少网络往返次数
2. **请求合并**：将多个小请求合并为一个大请求
3. **连接复用**：保持长连接
4. **请求缓存**：缓存频繁访问的数据
5. **通信方式选择**：根据场景自动选择最优通信方式

### **6.2 内存优化**

1. **对象池**：重用 RPC 请求对象
2. **延迟加载**：按需加载模块
3. **垃圾回收**：及时清理不再使用的缓存

### **6.3 启动时间优化**

1. **预加载**：在应用启动时预加载常用模块
2. **代码分割**：按需加载运行时代码
3. **Web Workers**：将部分计算放到后台线程

### **6.4 性能监控**

```typescript
// runtime/performance-monitor.ts
export class PerformanceMonitor {
  private metrics: Map<string, Metric> = new Map();

  startTrace(module: string, method: string): Trace {
    const id = `${module}.${method}:${Date.now()}`;
    const trace: Trace = {
      id,
      module,
      method,
      startTime: performance.now(),
      endTime: 0,
      duration: 0,
    };

    return trace;
  }

  endTrace(trace: Trace): void {
    trace.endTime = performance.now();
    trace.duration = trace.endTime - trace.startTime;

    const key = `${trace.module}.${trace.method}`;
    const metric = this.metrics.get(key) || {
      count: 0,
      totalDuration: 0,
      avgDuration: 0,
      minDuration: Infinity,
      maxDuration: 0,
    };

    metric.count++;
    metric.totalDuration += trace.duration;
    metric.avgDuration = metric.totalDuration / metric.count;
    metric.minDuration = Math.min(metric.minDuration, trace.duration);
    metric.maxDuration = Math.max(metric.maxDuration, trace.duration);

    this.metrics.set(key, metric);
  }

  getReport(): Record<string, Metric> {
    const report: Record<string, Metric> = {};
    this.metrics.forEach((metric, key) => {
      report[key] = metric;
    });
    return report;
  }
}

interface Trace {
  id: string;
  module: string;
  method: string;
  startTime: number;
  endTime: number;
  duration: number;
}

interface Metric {
  count: number;
  totalDuration: number;
  avgDuration: number;
  minDuration: number;
  maxDuration: number;
}
```

---

## **6. 挑战与解决方案**

### **6.1 技术挑战**

#### **挑战1：异步 API 的回调与 Promise 桥接**

**问题**：Node.js API 同时支持回调和 Promise，需要统一处理。
**解决方案**：

```typescript
// 自动检测调用方式
function callAsyncMethod(module: string, method: string, args: any[]) {
  const lastArg = args[args.length - 1];

  if (typeof lastArg === "function") {
    // 回调风格
    const callback = args.pop();
    return rpcClient.callAsync(module, method, args, callback);
  } else {
    // Promise 风格
    return rpcClient.call(module, method, args);
  }
}
```

#### **挑战2：事件循环集成**

**问题**：WebView 的事件循环与 Node.js 的 libuv 不同。
**解决方案**：

- 在宿主程序中实现事件循环适配器
- 使用 Web Workers 处理密集型任务
- 使用 `setImmediate` 和 `process.nextTick` 的桥接

#### **挑战3：原生模块支持**

**问题**：部分 npm 包依赖原生模块 (.node 文件)。
**解决方案**：

1. **polyfill**：为常用原生模块提供 JavaScript 实现
2. **动态链接**：在宿主程序中加载原生模块
3. **WASM 替代**：将原生模块编译为 WebAssembly

### **6.2 兼容性问题**

#### **不支持的 Node.js API**

| API              | 状态        | 替代方案                       |
| ---------------- | ----------- | ------------------------------ |
| `vm` 模块        | ❌ 不支持   | 安全性考虑，不支持代码动态执行 |
| `cluster` 模块   | ❌ 不支持   | 使用多进程替代                 |
| `inspector` 模块 | ⚠️ 部分支持 | 仅支持基本调试                 |
| `worker_threads` | ❌ 不支持   | 使用 Web Workers               |

#### **npm 包兼容性**

- ✅ **90%+ 包兼容**：纯 JavaScript 包
- ⚠️ **5-10% 需要调整**：依赖 Node.js 内置模块的包
- ❌ **1-5% 不兼容**：依赖原生模块或特定 Node.js 特性的包

### **6.3 安全考虑**

#### **权限系统**

```typescript
// runtime/permission-system.ts
export class PermissionSystem {
  private permissions: Map<string, boolean> = new Map();

  constructor() {
    // 默认权限
    this.setPermission("fs.read", true);
    this.setPermission("fs.write", false); // 默认不授予写权限
    this.setPermission("http.request", true);
    this.setPermission("process.exit", false);
  }

  async checkPermission(
    module: string,
    method: string,
    args: any[],
  ): Promise<boolean> {
    const key = `${module}.${method}`;

    if (this.permissions.has(key)) {
      return this.permissions.get(key)!;
    }

    // 如果没有明确权限，弹出确认对话框
    return await this.requestPermission(module, method, args);
  }

  private async requestPermission(
    module: string,
    method: string,
    args: any[],
  ): Promise<boolean> {
    // 在 WebView 中显示权限请求对话框
    return new Promise((resolve) => {
      const message = `应用请求 ${module}.${method} 权限。\n参数: ${JSON.stringify(args, null, 2)}`;

      // 使用 WebView 的确认对话框
      // 这里需要 WebView 提供对话框 API
      if (window.confirm(message)) {
        this.setPermission(`${module}.${method}`, true);
        resolve(true);
      } else {
        resolve(false);
      }
    });
  }

  private setPermission(key: string, allowed: boolean): void {
    this.permissions.set(key, allowed);
  }
}
```

#### **沙箱限制**

- 限制文件系统访问路径
- 网络请求白名单
- 进程创建限制
- 环境变量访问控制

---

## **7. 开发路线图**

### **阶段1：MVP (3个月)**

- ✅ 基础 WebSocket RPC 通信
- ✅ fs.readFile/writeFile 桥接
- ✅ path.join/dirname 桥接
- ✅ process.env/cwd 桥接
- ✅ 基础构建工具
- ✅ 示例应用

### **阶段2：核心功能 (4个月)**

- ✅ 完整内置模块桥接 (20+ 模块)
- ✅ 异步 API 支持 (Promise + Callback)
- ✅ IPC 通信实现
- ✅ 二进制协议支持
- ✅ 错误处理和调试工具
- ✅ 性能优化 (批量请求、缓存)
- ✅ 权限系统

### **阶段3：性能优化 (3个月)**

- ✅ 直接调用 + 代码注入实现
- ✅ 通信管理器智能选择
- ✅ 内存映射文件支持
- ✅ 全面性能优化
- ✅ 基准测试套件

### **阶段4：生态系统 (2个月)**

- ✅ npm 包兼容性测试
- ✅ 常用框架支持 (React, Vue, Express)
- ✅ 开发工具集成 (热重载、调试)
- ✅ 文档和示例
- ✅ 社区建设

### **阶段5：生产就绪 (2个月)**

- ✅ 完善的测试套件
- ✅ 性能基准测试
- ✅ 安全审计
- ✅ 发布 1.0 版本

---

## **8. 成功指标**

### **技术指标**

1. **体积**：最终应用 ≤ 5MB
2. **启动时间**：冷启动 < 2秒，热启动 < 500ms
3. **通信延迟**：
   - 直接调用：< 1ms
   - IPC + 二进制：< 2ms
   - WebSocket：< 10ms (本地)
4. **兼容性**：支持 90%+ 的 npm 包
5. **API 覆盖率**：Node.js 内置模块 ≥ 95%
6. **吞吐量**：≥ 10,000 调用/秒 (高频 API)

### **用户体验指标**

1. **开发者满意度**：NPS ≥ 50
2. **应用性能**：与原生应用性能差距 < 20%
3. **内存使用**：平均内存 ≤ 50MB
4. **CPU 使用**：空闲时 CPU ≤ 1%

### **生态指标**

1. **GitHub Stars**：10,000+
2. **贡献者**：100+
3. **npm 下载量**：10,000/月
4. **案例研究**：10+ 生产应用

---

## **9. 风险评估与缓解**

### **高风险项**

| 风险         | 概率 | 影响 | 缓解措施                   |
| ------------ | ---- | ---- | -------------------------- |
| 多层通信复杂度 | 中   | 高   | 模块化设计、详细文档、测试覆盖 |
| npm 包不兼容 | 高   | 中   | 渐进式兼容、polyfill、文档 |
| 安全漏洞     | 低   | 高   | 权限系统、沙箱、安全审计   |
| 社区接受度   | 中   | 高   | 开源、文档、示例、推广     |

### **中风险项**

| 风险         | 概率 | 影响 | 缓解措施                   |
| ------------ | ---- | ---- | -------------------------- |
| 平台差异     | 中   | 中   | 抽象平台差异、条件编译     |
| 性能优化难度 | 中   | 中   | 渐进式优化、基准测试       |
| 开发进度延迟 | 中   | 中   | 敏捷开发、里程碑、社区贡献 |
| 技术债务     | 高   | 中   | 代码审查、重构、测试       |
| 跨平台问题   | 中   | 中   | CI/CD、多平台测试          |

### **低风险项**

| 风险       | 概率 | 影响 | 缓解措施               |
| ---------- | ---- | ---- | ---------------------- |
| 依赖库过时 | 低   | 低   | 定期更新、依赖管理     |
| 文档不完善 | 中   | 低   | 自动文档生成、社区贡献 |

---

## **10. 总结**

### **项目愿景**

Node-Light Runtime 旨在创建一个**革命性的轻量级桌面应用开发平台**，通过创新的架构设计，实现：

- **极致的体积优化**（2-5MB vs 100-200MB）
- **完整的 Node.js 兼容性**（100% API 支持）
- **卓越的开发体验**（TypeScript + npm 生态）
- **优秀的性能表现**（原生系统调用 + 系统 WebView）

### **技术贡献**

1. **架构创新**：分离 JavaScript 执行与系统调用
2. **RPC 桥接**：高效、低延迟的通信协议
3. **模块代理**：透明的 Node.js API 兼容层
4. **构建工具**：自动化依赖分析和代码生成

### **商业价值**

1. **成本节约**：减少应用体积 80-90%，降低分发成本
2. **性能提升**：更快的启动时间和运行效率
3. **开发效率**：复用现有 npm 生态，降低学习成本
4. **市场机会**：填补轻量级桌面应用开发的空白

### **行动号召**

Node-Light Runtime 是一个**大胆但可行**的项目。它需要：

- **技术专家**：Rust、TypeScript、Node.js 专家
- **社区支持**：开源贡献者、早期采用者
- **企业合作**：寻求合作伙伴，共同推动生态发展

**如果你对这个项目感兴趣，欢迎加入！** 让我们共同创建下一代桌面应用开发平台。

---

## **附录**

### **A. 参考资料**

1. Node.js 源码：https://github.com/nodejs/node
2. Deno Node.js 兼容层：https://github.com/denoland/deno/tree/main/ext/node
3. Tauri 文档：https://tauri.app/
4. WebSocket 协议：https://tools.ietf.org/html/rfc6455

### **B. 示例代码仓库**

- GitHub: -
- 文档: -

### **C. 社区支持**

- Discord 频道: -
- 论坛: -

---

**文档版本**: 1.0  
**最后更新**: 2026-01-30
**许可证**: MIT License
