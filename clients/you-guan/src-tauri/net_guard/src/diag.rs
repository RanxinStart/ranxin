//! 事件采集对照诊断
//!
//! 目的单一：在同一台机器、同一组目标、同一套过滤条件、同一套订阅配置下，
//! 只改变「规则建在哪种会话」，看拒绝事件能否被采到。
//!
//! 每轮的输出必须能回答四件事，缺一条都不能下结论：
//!   1. 规则到底建成了没有（逐层 filterId）
//!   2. 探针到底连了哪个地址、结果是什么（区分基线可达与规则拒绝）
//!   3. 事件到底生成了没有（枚举）与送达了没有（回调）
//!   4. 规则撤掉后网络恢复没有（同目标重连）
//!
//! 这里不做判断，只把证据摆出来。结论写在 plan 里。

use std::net::{IpAddr, Ipv6Addr, SocketAddr, TcpStream};
use std::time::{Duration, Instant};

use windows::core::PCWSTR;
use windows::Win32::Foundation::HANDLE;
use windows::Win32::NetworkManagement::WindowsFilteringPlatform::*;

use crate::guard::{blob_to_string, enable_net_event_collection, subscribe_drops, RULE_NAME};
use crate::record::{wait_settle, Session};

const RPC_C_AUTHN_WINNT: u32 = 10;
const FWP_CONDITION_FLAG_IS_LOOPBACK: u32 = 0x0000_0001;

/// IPv4 探针目标：明确地址，不经过 DNS，避免解析结果掩盖真实的连接行为。
const V4_TARGET: &str = "1.1.1.1";
const V4_PORT: u16 = 443;
/// IPv6 探针目标：Cloudflare 的公开解析地址。
const V6_TARGET: &str = "2606:4700:4700::1111";
const V6_PORT: u16 = 443;

fn wide(s: &str) -> Vec<u16> {
    use std::os::windows::ffi::OsStrExt;
    std::ffi::OsStr::new(s)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

fn err_text(code: u32) -> String {
    if code == 0 {
        return "OK".into();
    }
    format!("0x{code:08X} ({})", std::io::Error::from_raw_os_error(code as i32))
}

/// FILETIME（1601 起，100ns）→ Unix 毫秒。
fn ft_ms(ft: windows::Win32::Foundation::FILETIME) -> u128 {
    let v = (((ft.dwHighDateTime as u64) << 32) | ft.dwLowDateTime as u64) as u128;
    (v / 10_000).saturating_sub(11_644_473_600_000)
}

/// 从 header 的联合体里取地址。
///
/// IPv4 字段是主机序 u32（数值本身即网络序地址），必须走 `to_be_bytes` 还原；
/// 直接按字节读内存会得到完全逆序的地址。IPv6 是网络序字节数组，按字节读即可。
unsafe fn addr_text(h: &FWPM_NET_EVENT_HEADER1, v6: bool) -> String {
    let lb = &h.Anonymous1 as *const _ as *const u8;
    let rb = &h.Anonymous2 as *const _ as *const u8;
    let (l, r): (IpAddr, IpAddr) = if v6 {
        let mut la = [0u8; 16];
        let mut ra = [0u8; 16];
        for i in 0..16 {
            la[i] = *lb.add(i);
            ra[i] = *rb.add(i);
        }
        (
            IpAddr::V6(Ipv6Addr::from(la)),
            IpAddr::V6(Ipv6Addr::from(ra)),
        )
    } else {
        let lu = &h.Anonymous1 as *const _ as *const u32;
        let ru = &h.Anonymous2 as *const _ as *const u32;
        (
            IpAddr::V4(std::net::Ipv4Addr::from((*lu).to_be_bytes())),
            IpAddr::V4(std::net::Ipv4Addr::from((*ru).to_be_bytes())),
        )
    };
    format!("{l}:{} → {r}:{}", h.localPort, h.remotePort)
}

fn sock(host: &str, port: u16) -> Option<SocketAddr> {
    let ip: IpAddr = host.parse().ok()?;
    Some(SocketAddr::new(ip, port))
}

/// 一次受控连接。返回 (结果描述, 原始错误码, 耗时毫秒)。
///
/// 错误码是判读的核心：`10013` = 被规则拒绝；`10061` = 无人监听（放行）；
/// `10051`/`10060` = 路由不可达或超时（IPv6 常见，说明基线本身不通，不能算拦截结果）。
fn probe(host: &str, port: u16, secs: u64) -> (String, u32, u128) {
    let Some(addr) = sock(host, port) else {
        return (format!("地址无法解析: {host}"), 0, 0);
    };
    let started = Instant::now();
    match TcpStream::connect_timeout(&addr, Duration::from_secs(secs)) {
        Ok(_) => ("已建立".into(), 0, started.elapsed().as_millis()),
        Err(e) => {
            let code = e.raw_os_error().unwrap_or(0) as u32;
            let what = match code {
                10013 => "被拒绝 WSAEACCES",
                10061 => "拒绝连接 无人监听",
                10051 => "网络不可达",
                10060 => "超时",
                _ => "失败",
            };
            (what.to_string(), code, started.elapsed().as_millis())
        }
    }
}

fn verdict(code: u32) -> &'static str {
    match code {
        0 => "可达",
        10013 => "被规则拒绝",
        10061 => "放行但无人监听",
        10051 | 10060 => "基线不通",
        _ => "其他失败",
    }
}

/// 规则兜底清理：任何返回路径（含 panic）都要撤销，否则会污染后续轮次。
struct RuleGuard {
    engine: HANDLE,
    ids: Vec<u64>,
}

impl RuleGuard {
    fn clear(&mut self) -> u32 {
        let mut failed = 0;
        for id in std::mem::take(&mut self.ids) {
            let rc = unsafe { FwpmFilterDeleteById0(self.engine, id) };
            println!("[evtest]   撤销 filterId={id} → {}", err_text(rc));
            if rc != 0 {
                failed += 1;
            }
        }
        failed
    }
}

impl Drop for RuleGuard {
    fn drop(&mut self) {
        for id in std::mem::take(&mut self.ids) {
            unsafe {
                let _ = FwpmFilterDeleteById0(self.engine, id);
            }
        }
    }
}

pub fn run_evtest(args: &[String]) -> i32 {
    let mut ordinary = false;
    let mut target = String::new();
    let mut i = 0;
    while i < args.len() {
        match args[i].as_str() {
            "--rule-session" => {
                ordinary = args.get(i + 1).map(|v| v == "ordinary").unwrap_or(false);
                i += 1;
            }
            "--target" => {
                target = args.get(i + 1).cloned().unwrap_or_default();
                i += 1;
            }
            other => {
                if !other.starts_with("--") {
                    target = other.to_string();
                }
            }
        }
        i += 1;
    }
    if target.is_empty() {
        target = std::env::current_exe()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default();
    }

    let mode = if ordinary { "ordinary" } else { "dynamic" };
    println!("[evtest] ===== 本轮：规则会话 = {mode} =====");
    println!("[evtest] 构建 {} / 目标 {target}", crate::BUILD_TAG);

    unsafe {
        // ── 0. 会话 ──
        let flags = if ordinary { 0 } else { FWPM_SESSION_FLAG_DYNAMIC };
        let mut session = FWPM_SESSION0 { flags, ..Default::default() };
        let mut engine = HANDLE::default();
        let rc = FwpmEngineOpen0(
            PCWSTR::null(),
            RPC_C_AUTHN_WINNT,
            None,
            Some(&mut session as *mut _ as *const _),
            &mut engine,
        );
        if rc != 0 {
            println!("[evtest] 会话打开失败 {}，本轮未执行", err_text(rc));
            return 1;
        }
        println!(
            "[evtest] 会话已建立：flags={:#x} sessionKey={:?}",
            flags, session.sessionKey
        );

        let mut guard = RuleGuard { engine, ids: Vec::new() };

        // ── 1. 基线：规则建立之前，先确认两个目标本身可达 ──
        // 不做这一步，"连不上"会被误当成"拦住了"。
        println!("[evtest] ── ① 基线（无规则）──");
        let (v4_base, v4_base_code, v4_base_ms) = probe(V4_TARGET, V4_PORT, 3);
        println!(
            "[evtest]   IPv4 {V4_TARGET}:{V4_PORT} → {v4_base} [{v4_base_code}] {v4_base_ms}ms（{}）",
            verdict(v4_base_code)
        );
        let (v6_base, v6_base_code, v6_base_ms) = probe(V6_TARGET, V6_PORT, 3);
        println!(
            "[evtest]   IPv6 [{V6_TARGET}]:{V6_PORT} → {v6_base} [{v6_base_code}] {v6_base_ms}ms（{}）",
            verdict(v6_base_code)
        );
        let v4_base_ok = v4_base_code == 0;
        let v6_base_ok = v6_base_code == 0;

        // ── 2. 取 appId ──
        let w = wide(&target);
        let mut app_id: *mut FWP_BYTE_BLOB = std::ptr::null_mut();
        let rc = FwpmGetAppIdFromFileName0(PCWSTR(w.as_ptr()), &mut app_id);
        if rc != 0 {
            println!("[evtest] 取 appId 失败 {}，本轮未执行", err_text(rc));
            return 1;
        }
        let app_text = blob_to_string(app_id);
        println!("[evtest] ── ② 规则身份 ──");
        println!("[evtest]   appId={app_text}（{} 字节）", (*app_id).size);

        // ── 3. 逐层建规则，逐层记录 filterId ──
        println!("[evtest] ── ③ 建立规则（逐层）──");
        let mut layers: Vec<(&str, windows::core::GUID, u64, u32)> = Vec::new();
        for (name, layer) in [
            ("IPv4", FWPM_LAYER_ALE_AUTH_CONNECT_V4),
            ("IPv6", FWPM_LAYER_ALE_AUTH_CONNECT_V6),
        ] {
            let mut c1: FWPM_FILTER_CONDITION0 = std::mem::zeroed();
            c1.fieldKey = FWPM_CONDITION_ALE_APP_ID;
            c1.matchType = FWP_MATCH_EQUAL;
            c1.conditionValue.r#type = FWP_BYTE_BLOB_TYPE;
            c1.conditionValue.Anonymous.byteBlob = app_id;

            let mut c2: FWPM_FILTER_CONDITION0 = std::mem::zeroed();
            c2.fieldKey = FWPM_CONDITION_FLAGS;
            c2.matchType = FWP_MATCH_FLAGS_NONE_SET;
            c2.conditionValue.r#type = FWP_UINT32;
            c2.conditionValue.Anonymous.uint32 = FWP_CONDITION_FLAG_IS_LOOPBACK;

            let mut conds = [c1, c2];
            let mut filter: FWPM_FILTER0 = std::mem::zeroed();
            let mut name_w = wide(RULE_NAME);
            filter.displayData.name = windows::core::PWSTR(name_w.as_mut_ptr());
            filter.layerKey = layer;
            filter.action.r#type = FWP_ACTION_BLOCK;
            filter.numFilterConditions = 2;
            filter.filterCondition = conds.as_mut_ptr();

            let mut id = 0u64;
            let rc = FwpmFilterAdd0(engine, &filter, None, Some(&mut id));
            println!(
                "[evtest]   {name} layer={} 建规则 → {} filterId={id}",
                layer_name(layer),
                err_text(rc)
            );
            if rc == 0 {
                guard.ids.push(id);
            }
            layers.push((name, layer, id, rc));
        }

        let created = guard.ids.len();
        if created == 0 {
            println!("[evtest] 规则一条都没建成（需要管理员），本轮未执行，不能记作零事件");
            return 2;
        }
        if created < 2 {
            println!("[evtest] 警告：双栈未全覆盖，本轮结论只对已建成的层成立");
        }

        // ── 4. 订阅：无过滤模板 + 零 sessionKey（文档基线） ──
        // 订阅必须先于探针，否则第一批事件会落在订阅建立之前。
        println!("[evtest] ── ④ 事件订阅 ──");
        let opts = FWPM_SESSION0::default();
        let mut ev_engine = HANDLE::default();
        let rc = FwpmEngineOpen0(
            PCWSTR::null(),
            RPC_C_AUTHN_WINNT,
            None,
            Some(&opts as *const _),
            &mut ev_engine,
        );
        if rc != 0 {
            println!("[evtest]   事件会话打开失败 {}（枚举与回调都不可用）", err_text(rc));
            guard.clear();
            return 1;
        }
        let opt_rc = enable_net_event_collection(ev_engine);
        println!("[evtest]   收集开关 COLLECT_NET_EVENTS → {}", err_text(opt_rc));

        let rec = Session::new(&target, &app_text);
        rec.counts.expect(&guard.ids);
        let ctx = &rec as *const Session as *const std::ffi::c_void;
        let sub = subscribe_drops(ev_engine, opts.sessionKey, ctx);
        println!(
            "[evtest]   订阅（enumTemplate=NULL, sessionKey={:?}）→ {}",
            opts.sessionKey,
            if sub.is_some() { "成功".to_string() } else { "失败".to_string() }
        );

        // ── 5. 探针：明确地址、逐协议、单次 ──
        println!("[evtest] ── ⑤ 探针（同目标、单次）──");
        let (v4_res, v4_code, v4_ms) = probe(V4_TARGET, V4_PORT, 3);
        println!(
            "[evtest]   IPv4 {V4_TARGET}:{V4_PORT} → {v4_res} [{v4_code}] {v4_ms}ms（{}）",
            verdict(v4_code)
        );
        let (v6_res, v6_code, v6_ms) = probe(V6_TARGET, V6_PORT, 3);
        println!(
            "[evtest]   IPv6 [{V6_TARGET}]:{V6_PORT} → {v6_res} [{v6_code}] {v6_ms}ms（{}）",
            verdict(v6_code)
        );

        // 等事件稳定。下界 = 本次被拒的连接数：实测每次拒绝至少产生 1 条事件，
        // 拿它当下界比"静默 400ms"可靠——上一轮就是静默窗口先到、事件后到，
        // 结果把"已生成且已送达"误判成"未送达"。
        let blocked = [v4_code, v6_code].iter().filter(|c| **c == 10013).count() as u64;
        let settled = wait_settle(&rec, blocked, 8000, 500);

        // ── 6. 四段计数 ──
        let c = &rec.counts;
        let (raw, drops, matched) = (c.get(&c.raw), c.get(&c.drops), c.get(&c.matched));
        let (written, dropped_rec, dup) = rec.stats();
        println!("[evtest] ── ⑥ 回调计数 ──");
        println!("[evtest]   等待事件稳定 {settled}ms（下界 {blocked} 条）");
        println!(
            "[evtest]   raw={raw} drop={drops} matched={matched} written={written}（合并重复 {dup}，溢出丢弃 {dropped_rec}）"
        );
        println!("[evtest]   期望命中的 filterId={:?}", guard.ids);

        // ── 7. 枚举：事件是否生成（不经过订阅） ──
        println!("[evtest] ── ⑦ 枚举（撤销规则之前）──");
        let (enum_rc, enum_total, enum_hit) = enum_scan(ev_engine, &guard.ids);

        // ── 8. 撤销规则并核对清理结果 ──
        println!("[evtest] ── ⑧ 撤销规则 ──");
        let del_fail = guard.clear();
        if sub.is_some() {
            let _ = FwpmNetEventUnsubscribe0(ev_engine, sub.unwrap());
        }
        let _ = FwpmEngineClose0(ev_engine);
        let _ = FwpmEngineClose0(engine);
        println!(
            "[evtest]   清理结果：{} 条撤销成功，{del_fail} 条失败",
            (created as u32).saturating_sub(del_fail)
        );

        // ── 9. 撤销后重连：证明规则真的没了 ──
        println!("[evtest] ── ⑨ 撤销后重连 ──");
        let (v4_after, v4_after_code, _) = probe(V4_TARGET, V4_PORT, 3);
        println!(
            "[evtest]   IPv4 {V4_TARGET}:{V4_PORT} → {v4_after} [{v4_after_code}]（{}）",
            verdict(v4_after_code)
        );
        let (v6_after, v6_after_code, _) = probe(V6_TARGET, V6_PORT, 3);
        println!(
            "[evtest]   IPv6 [{V6_TARGET}]:{V6_PORT} → {v6_after} [{v6_after_code}]（{}）",
            verdict(v6_after_code)
        );

        // ── 10. 一句话汇总，供脚本或自检解析 ──
        println!(
            "[evtest] 汇总 mode={mode} v4_base={v4_base_code} v6_base={v6_base_code} v4_probe={v4_code} v6_probe={v6_code} raw={raw} drop={drops} matched={matched} written={written} dup={dup} settle_ms={settled} enum_rc={enum_rc} enum_total={enum_total} enum_hit={enum_hit} cleanup_fail={del_fail}"
        );

        // 判读只陈述事实，不代替结论
        if !v4_base_ok {
            println!("[evtest] 注意：IPv4 基线不可达，本轮 IPv4 结果不能作为拦截证据");
        }
        if !v6_base_ok {
            println!("[evtest] 注意：IPv6 基线不可达（[{V6_TARGET}] 无路由或超时），IPv6 结果不能作为拦截证据");
        }
        match (enum_hit, matched) {
            (n, m) if n > 0 && m > 0 => println!("[evtest] 事件已生成且已送达（枚举 {n}，回调 {m}）"),
            (n, 0) if n > 0 => println!("[evtest] 事件已生成但未送达（枚举 {n}，回调 0）：查订阅与回调时序"),
            (0, m) if m > 0 => println!("[evtest] 回调有事件但枚举没有：枚举窗口或句柄问题"),
            _ => println!("[evtest] 生成与送达均未观测到：本轮该会话类型的规则不产生可采集事件"),
        }
        0
    }
}

/// 枚举事件队列，返回 (返回码, 总条数, 命中本轮 filterId 的条数)。
fn enum_scan(engine: HANDLE, ids: &[u64]) -> (u32, u32, u32) {
    unsafe {
        let mut h = HANDLE::default();
        let rc = FwpmNetEventCreateEnumHandle0(engine, None, &mut h);
        if rc != 0 {
            println!("[evtest]   建枚举句柄失败 {}", err_text(rc));
            return (rc, 0, 0);
        }
        let mut entries: *mut *mut FWPM_NET_EVENT1 = std::ptr::null_mut();
        let mut n = 0u32;
        let rc = FwpmNetEventEnum1(engine, h, 256, &mut entries, &mut n);
        if rc != 0 {
            println!("[evtest]   枚举失败 {}", err_text(rc));
            let _ = FwpmNetEventDestroyEnumHandle0(engine, h);
            return (rc, 0, 0);
        }
        println!("[evtest]   枚举返回 {} 条（最多取 256）", n);

        let mut hits = 0u32;
        let mut drop_total = 0u32;
        if !entries.is_null() {
            for i in 0..n as usize {
                let ev = *entries.add(i);
                if ev.is_null() {
                    continue;
                }
                let e = &*ev;
                if e.r#type != FWPM_NET_EVENT_TYPE_CLASSIFY_DROP {
                    continue;
                }
                drop_total += 1;
                let cd = e.Anonymous.classifyDrop;
                if cd.is_null() {
                    continue;
                }
                let fid = (*cd).filterId;
                let lid = (*cd).layerId;
                if ids.contains(&fid) {
                    hits += 1;
                    println!(
                        "[evtest]   枚举命中 t={} filter={fid} layer={lid} app={} proto={} {}",
                        ft_ms(e.header.timeStamp),
                        short_app(&e.header.appId),
                        e.header.ipProtocol,
                        addr_text(&e.header, e.header.ipVersion.0 == 1)
                    );
                }
            }
            FwpmFreeMemory0(&mut entries as *mut _ as *mut *mut core::ffi::c_void);
        }
        let _ = FwpmNetEventDestroyEnumHandle0(engine, h);
        println!("[evtest]   其中 CLASSIFY_DROP {drop_total} 条，命中本轮规则 {hits} 条");
        (0, n, hits)
    }
}

fn short_app(blob: &FWP_BYTE_BLOB) -> String {
    let s = blob_to_string(blob as *const FWP_BYTE_BLOB as *mut FWP_BYTE_BLOB);
    s.rsplit('\\').next().unwrap_or(&s).to_string()
}

/// 把层 GUID 换成可读名字，便于人工核对事件里的 layerId。
fn layer_name(g: windows::core::GUID) -> String {
    if g == FWPM_LAYER_ALE_AUTH_CONNECT_V4 {
        "ALE_AUTH_CONNECT_V4".into()
    } else if g == FWPM_LAYER_ALE_AUTH_CONNECT_V6 {
        "ALE_AUTH_CONNECT_V6".into()
    } else {
        format!("{g:?}")
    }
}
