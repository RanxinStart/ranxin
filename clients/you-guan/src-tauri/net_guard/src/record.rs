//! 会话记录模型与 JSONL 落盘
//!
//! 对应 plan 的「会话与记录」：记录带 `sessionId`，结果只取三态，溢出计数，
//! 结束时先写临时文件再发布，不写入游戏目录。

use std::collections::HashMap;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, RwLock};
use std::time::{SystemTime, UNIX_EPOCH};

pub const MAX_RECORDS: usize = 10_000;

/// 需要预先解析成 IP 的主机名。
///
/// 事件里只有 IP，没有域名；不做这一步，界面就永远是一串陌生地址，
/// 用户只能自己去查归属地（而且经常查错，比如把 fake-ip 当成公网地址）。
/// 这里在会话开始时解析一次，把 IP → 主机名 建表，记录里就能带上域名，
/// 主程序侧的 `label_for` 再把它翻成"引擎分析 / 崩溃上报"这类用途说明。
///
/// 只放**具体主机名**，不要放根域：`unity3d.com` 解析出来的是它自己，
/// 而不是 `engine-data.unity3d.com` 这种真正被连接的名字。
pub const LABEL_HOSTS: &[&str] = &[
    // Unity 引擎运行时遥测 / Analytics（任何 Unity 游戏启动都会连）
    "engine-data.unity3d.com",
    "config.uca.cloud.unity3d.com",
    "config.services.api.unity.com",
    "cdp.cloud.unity3d.com",
    "api.uca.cloud.unity3d.com",
    "core.cloud.unity3d.com",
    "analytics.unity3d.com",
    // 常见崩溃上报
    "o0.ingest.sentry.io",
    "o1.ingest.sentry.io",
    "firebase-settings.crashlytics.com",
];

/// IP → 主机名。会话开始后由后台线程解析填入，事件回调只读。
///
/// 用 `RwLock<Option<..>>` 而不是 `OnceLock`：解析在子线程里跑，结果可能晚于
/// 首批事件到达；`OnceLock` 不允许二次写入，一旦首批事件抢先读到空表，
/// 这一整局就再也补不上域名了。
static LABEL_IPS: RwLock<Option<HashMap<String, String>>> = RwLock::new(None);

pub fn set_label_map(map: HashMap<String, String>) {
    if let Ok(mut w) = LABEL_IPS.write() {
        *w = Some(map);
    }
}

/// 按 IP 查主机名。没注册或没命中时返回 None（记录里就不带域名）。
pub fn label_host_of(ip: &str) -> Option<String> {
    LABEL_IPS.read().ok()?.as_ref()?.get(ip).cloned()
}

/// 后台解析 `LABEL_HOSTS`，立即返回 JoinHandle（结束时 join 可拿到条目数）。
///
/// 必须异步：解析要发 DNS 查询，被墙或无响应的域名每个能拖 1-2 秒，
/// 十来个串起来就是十几秒。这一步位于会话就绪路径上，同步做会把游戏启动一起拖住。
/// 代价是首批事件可能查不到域名，但 Unity 这类服务会反复重连，后续事件能补上。
pub fn spawn_label_resolver() -> std::thread::JoinHandle<usize> {
    std::thread::spawn(|| {
        let map = resolve_label_hosts();
        let n = map.len();
        set_label_map(map);
        n
    })
}

/// 解析 `LABEL_HOSTS` 成 IP → 主机名 表。解析失败的条目直接跳过：
/// 某些域名在特定网络下不可达，不能因此让整张表作废。
pub fn resolve_label_hosts() -> HashMap<String, String> {
    use std::net::ToSocketAddrs;
    let mut map = HashMap::new();
    for host in LABEL_HOSTS {
        match (*host, 0u16).to_socket_addrs() {
            Ok(addrs) => {
                for a in addrs {
                    map.entry(a.ip().to_string()).or_insert_with(|| (*host).to_string());
                }
            }
            Err(_) => continue,
        }
    }
    map
}

#[derive(Debug, Clone)]
pub struct Record {
    pub t_ms: u128,
    /// drop / connect / dns
    pub event: &'static str,
    pub proto: String,
    pub remote: String,
    pub remote_port: u16,
    pub app: String,
    /// 拒绝 / 已建立 / 未知
    pub result: &'static str,
    /// (域名, 来源, 置信度)
    pub domain: Option<(String, &'static str, &'static str)>,
}

/// 事件链路的诊断计数。
///
/// 拆开是为了回答"卡在哪一段"：回调一次都没进（raw=0）、进来了但不是丢弃事件
/// （raw>0, drops=0）、是丢弃事件但不是本规则的（drops>0, matched=0）、
/// 全都对上了但没入库（matched>0, records=0）。只看"记录 0 条"永远分不清。
#[derive(Default)]
pub struct Counts {
    /// WFP 回调被调用的次数
    pub raw: AtomicU64,
    /// 其中事件类型为 CLASSIFY_DROP 的次数
    pub drops: AtomicU64,
    /// 其中事件类型为 CLASSIFY_ALLOW 的次数
    pub allows: AtomicU64,
    /// 其中 filterId 命中本会话预期规则的次数
    pub matched: AtomicU64,
    /// 本会话期望命中的 filterId（建规则后写入）
    pub expected: Mutex<Vec<u64>>,
}

impl Counts {
    pub fn bump(&self, which: &AtomicU64) {
        which.fetch_add(1, Ordering::Relaxed);
    }

    pub fn get(&self, which: &AtomicU64) -> u64 {
        which.load(Ordering::Relaxed)
    }

    pub fn expect(&self, ids: &[u64]) {
        let mut e = self.expected.lock().unwrap();
        e.clear();
        e.extend_from_slice(ids);
    }

    pub fn is_expected(&self, filter_id: u64) -> bool {
        self.expected.lock().unwrap().contains(&filter_id)
    }

    /// 本会话期望命中的 filterId 快照，用于日志/回执核对。
    pub fn expected_ids(&self) -> Vec<u64> {
        self.expected.lock().unwrap().clone()
    }
}

pub struct Session {
    pub id: String,
    pub game: String,
    pub app_id: String,
    pub started_ms: u128,
    pub counts: Counts,
    records: Mutex<Vec<Record>>,
    dropped: Mutex<usize>,
    /// 同一连接被合并掉的重复事件条数。
    ///
    /// 实测同一次拒绝会连着来两条事件（本地端口不同、时间相差 1 个 100ns 单位），
    /// 直接入库会让界面出现两条一模一样的记录。合并必须计数，否则"少了一条"
    /// 和"本来就只拦了一次"分不清。
    dup: AtomicU64,
}

impl Session {
    pub fn new(game: &str, app_id: &str) -> Self {
        let now = now_ms();
        // 会话标识 = 起始时刻 + 目标路径摘要，避免同一台机器上多次启动串号
        let id = format!("{}-{:016x}", now, fnv(game.as_bytes()));
        Self {
            id,
            game: game.to_string(),
            app_id: app_id.to_string(),
            started_ms: now,
            counts: Counts::default(),
            records: Mutex::new(Vec::new()),
            dropped: Mutex::new(0),
            dup: AtomicU64::new(0),
        }
    }

    /// 用调用方生成的会话 id 建会话。
    ///
    /// id 必须由宿主生成并下发：辅助进程自己生成的话，界面拿到的会话号
    /// 与 JSONL 文件名、启动记录对不上，出了事没法把「这一局」和「这份记录」关联起来。
    pub fn with_id(id: &str, game: &str, app_id: &str) -> Self {
        let mut s = Self::new(game, app_id);
        if !id.is_empty() {
            s.id = id.to_string();
        }
        s
    }

    /// 事件是否来自本会话的目标程序。
    ///
    /// `counts.is_expected` 判的是"这条 drop 是不是本会话自己的规则干的"。
    /// 一旦有别的过滤器抢先丢弃（系统默认规则、第三方防火墙），filterId 对不上，
    /// matched 恒为 false，整批事件会被丢掉，界面上就永远是"零记录"。
    /// 归属应该按 appId 判，而不是按谁来拦——用户要看的是"目标程序连了哪里"。
    pub fn is_target_app(&self, app: &str) -> bool {
        !self.app_id.is_empty() && self.app_id.eq_ignore_ascii_case(app)
    }

    pub fn push(&self, r: Record) {
        let mut v = self.records.lock().unwrap();
        // 同一目标在 1 秒内重复出现，视为同一次拦截的重复事件。
        // WFP 对一次被拒连接可能投递多条事件（本地端口不同），不去重会让
        // 界面把一次拦截显示成多次。合并数单独计数，保留可核对性。
        if let Some(last) = v.last() {
            let same = last.remote == r.remote
                && last.remote_port == r.remote_port
                && last.proto == r.proto
                && last.app == r.app;
            if same && r.t_ms.saturating_sub(last.t_ms) < 1000 {
                self.dup.fetch_add(1, Ordering::Relaxed);
                return;
            }
        }
        if v.len() >= MAX_RECORDS {
            v.remove(0);
            *self.dropped.lock().unwrap() += 1;
        }
        v.push(r);
    }

    /// (入库条数, 溢出丢弃条数, 合并重复条数)
    pub fn stats(&self) -> (usize, usize, u64) {
        (
            self.records.lock().unwrap().len(),
            *self.dropped.lock().unwrap(),
            self.dup.load(Ordering::Relaxed),
        )
    }

    pub fn count(&self) -> (usize, usize) {
        (self.records.lock().unwrap().len(), *self.dropped.lock().unwrap())
    }

    pub fn write_jsonl(&self, root: &Path) -> Result<PathBuf, String> {
        let dir = root.join(game_key(&self.game));
        fs::create_dir_all(&dir).map_err(|e| format!("建立目录失败: {e}"))?;
        let final_path = dir.join(format!("{}.jsonl", self.id));
        let tmp_path = dir.join(format!("{}.jsonl.tmp", self.id));

        let (count, dropped) = self.count();
        {
            let f = fs::File::create(&tmp_path).map_err(|e| format!("建立文件失败: {e}"))?;
            let mut w = std::io::BufWriter::new(f);
            writeln!(w, "{}", self.header_json()).map_err(|e| e.to_string())?;

            let records = self.records.lock().unwrap();
            for r in records.iter() {
                writeln!(w, "{}", record_json(r)).map_err(|e| e.to_string())?;
            }

            writeln!(w, "{}", summary_json(count, dropped)).map_err(|e| e.to_string())?;
            w.flush().map_err(|e| e.to_string())?;
        }

        fs::rename(&tmp_path, &final_path).map_err(|e| format!("发布失败: {e}"))?;
        Ok(final_path)
    }

    /// 会话头。流式与一次性写入共用，避免两处格式漂移。
    pub fn header_json(&self) -> String {
        format!(
            "{{\"v\":1,\"kind\":\"session\",\"sessionId\":\"{}\",\"game\":{},\"appId\":{},\"startedAt\":\"{}\",\"tool\":\"net_guard {}\"}}",
            self.id,
            quote(&self.game),
            quote(&self.app_id),
            iso8601(self.started_ms),
            env!("CARGO_PKG_VERSION"),
        )
    }

    /// 已落盘游标之后新增的记录（克隆）。
    pub fn records_since(&self, from: usize) -> Vec<Record> {
        let v = self.records.lock().unwrap();
        v.iter().skip(from).cloned().collect()
    }
}

fn record_json(r: &Record) -> String {
    let domain = match &r.domain {
        Some((name, source, conf)) => format!(
            ",\"domain\":{},\"source\":\"{}\",\"confidence\":\"{}\"",
            quote(name),
            source,
            conf
        ),
        None => String::new(),
    };
    format!(
        "{{\"v\":1,\"kind\":\"record\",\"t\":\"{}\",\"event\":\"{}\",\"proto\":\"{}\",\"remote\":{},\"port\":{},\"app\":{},\"result\":\"{}\"{}}}",
        iso8601(r.t_ms),
        r.event,
        r.proto,
        quote(&r.remote),
        r.remote_port,
        quote(&r.app),
        r.result,
        domain,
    )
}

fn summary_json(count: usize, dropped: usize) -> String {
    format!(
        "{{\"v\":1,\"kind\":\"summary\",\"endedAt\":\"{}\",\"records\":{},\"dropped\":{}}}",
        iso8601(now_ms()),
        count,
        dropped
    )
}

/// 边发生边写。
///
/// 为什么不能沿用「结束时整份写入」：游戏在跑的那几十分钟里，界面上什么都看不到，
/// 用户会以为功能没生效——而这恰好是「拦截已生效、只是没落盘」最容易误判的时刻。
///
/// 落盘放在辅助进程的主循环里（约每 500ms 一次），不在 WFP 回调里做文件 IO：
/// 回调必须尽快返回，写文件会把事件投递拖慢甚至丢事件。
pub struct Stream {
    file: fs::File,
    path: PathBuf,
    /// 已写入文件的记录条数。回调只往内存 push，这里按游标补齐。
    written: usize,
}

impl Stream {
    pub fn create(root: &Path, s: &Session) -> Result<Self, String> {
        let dir = root.join(game_key(&s.game));
        fs::create_dir_all(&dir).map_err(|e| format!("建立目录失败: {e}"))?;
        let path = dir.join(format!("{}.jsonl", s.id));
        let mut file = fs::File::create(&path).map_err(|e| format!("建立文件失败: {e}"))?;
        writeln!(file, "{}", s.header_json()).map_err(|e| e.to_string())?;
        file.flush().map_err(|e| e.to_string())?;
        Ok(Self {
            file,
            path,
            written: 0,
        })
    }

    /// 追加尚未落盘的记录，返回本次写入条数。
    pub fn flush(&mut self, s: &Session) -> Result<usize, String> {
        let pending = s.records_since(self.written);
        if pending.is_empty() {
            return Ok(0);
        }
        for r in &pending {
            writeln!(self.file, "{}", record_json(r)).map_err(|e| e.to_string())?;
        }
        self.file.flush().map_err(|e| e.to_string())?;
        self.written += pending.len();
        Ok(pending.len())
    }

    /// 补齐剩余记录并写摘要，返回最终路径。
    pub fn finish(mut self, s: &Session) -> Result<PathBuf, String> {
        self.flush(s)?;
        let (count, dropped) = s.count();
        writeln!(self.file, "{}", summary_json(count, dropped)).map_err(|e| e.to_string())?;
        self.file.flush().map_err(|e| e.to_string())?;
        Ok(self.path)
    }
}

/// 默认落盘目录：应用数据目录下按游戏分目录，**不进游戏目录**。
pub fn default_dir() -> PathBuf {
    let base = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| ".".into());
    PathBuf::from(base).join("YouGuan").join("net-activity")
}

pub fn game_key(path: &str) -> String {
    format!("{:016x}", fnv(path.to_lowercase().as_bytes()))
}

fn fnv(bytes: &[u8]) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in bytes {
        h ^= *b as u64;
        h = h.wrapping_mul(0x0000_0100_0000_01b3);
    }
    h
}

/// 等待事件投递稳定。
///
/// 实测投递延迟可以超过 400ms：被拒连接是立即返回的，但 net event 由引擎
/// 异步排队投递。固定静默窗口会让"事件还在路上"被误判成"没有事件"。
///
/// 判据改成两段：
///   - `expect_min > 0` 时，先等命中条数达到这个下界（本机实测每次拒绝至少 1 条）
///   - 达到下界后（或本来就为 0），再等 `quiet_ms` 没有新事件才算稳定
/// 上限 `max_ms` 兜底，避免永远等下去。返回实际等待毫秒数。
pub fn wait_settle(rec: &Session, expect_min: u64, max_ms: u64, quiet_ms: u64) -> u64 {
    let step = 25u64;
    let mut waited = 0u64;
    let mut quiet = 0u64;
    let mut last = rec.counts.get(&rec.counts.raw);
    loop {
        let matched = rec.counts.get(&rec.counts.matched);
        let now = rec.counts.get(&rec.counts.raw);
        if now != last {
            last = now;
            quiet = 0;
        } else {
            quiet += step;
        }
        let reached = expect_min == 0 || matched >= expect_min;
        if reached && quiet >= quiet_ms {
            return waited;
        }
        if waited >= max_ms {
            return waited;
        }
        std::thread::sleep(std::time::Duration::from_millis(step));
        waited += step;
    }
}

pub fn now_ms() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

/// JSON 字符串转义。路径里的反斜杠必须处理，否则产出的行不是合法 JSON。
fn quote(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    out.push('"');
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

/// 毫秒时间戳 → ISO 8601（UTC）。不引入日期库，用 Howard Hinnant 的 civil_from_days。
pub fn iso8601(ms: u128) -> String {
    let secs = (ms / 1000) as i64;
    let millis = (ms % 1000) as u32;
    let days = secs.div_euclid(86400);
    let sod = secs.rem_euclid(86400);
    let (y, m, d) = civil_from_days(days);
    format!(
        "{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}.{millis:03}Z",
        sod / 3600,
        (sod % 3600) / 60,
        sod % 60
    )
}

fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (if m <= 2 { y + 1 } else { y }, m, d)
}
