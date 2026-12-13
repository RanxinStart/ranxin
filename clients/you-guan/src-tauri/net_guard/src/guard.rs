//! WFP 拦截原型
//!
//! 只在 `ALE_AUTH_CONNECT_V4/V6` 上按 appId 建 BLOCK，并用条件取反排除回环。
//! 会话是动态的：`FwpmEngineClose0` 一关，规则自动消失，不写注册表、不影响其他程序。
//!
//! 用法：
//!   net_guard guard -- <exe> [args...]     建规则并启动子进程
//!   net_guard connect <host> <port>        受控目标：尝试一次 TCP 连接并报告错误码

use std::ffi::OsStr;
use std::os::windows::ffi::OsStrExt;

use windows::core::PCWSTR;
use windows::Win32::Foundation::HANDLE;
use windows::Win32::NetworkManagement::WindowsFilteringPlatform::*;

use crate::record::{default_dir, now_ms, Record, Session};

const RPC_C_AUTHN_WINNT: u32 = 10;
/// `FWP_CONDITION_FLAG_IS_LOOPBACK`，fwptypes.h 里的原值；crate 未导出时用字面量。
const FWP_CONDITION_FLAG_IS_LOOPBACK: u32 = 0x0000_0001;

/// 本程序建的所有规则都用这个显示名前缀，事故后按它扫残留。
pub(crate) const RULE_NAME: &str = "YouGuan net guard";

fn wide(s: &str) -> Vec<u16> {
    OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
}

fn err_text(code: u32) -> String {
    if code == 0 {
        return "OK".into();
    }
    let sys = std::io::Error::from_raw_os_error(code as i32).to_string();
    format!("0x{code:08X} ({sys})")
}

/// 在引擎里枚举事件，数出 `filterId` 命中本轮的丢弃事件。
///
/// 这是「生成」与「送达」的分界线：枚举有、回调没有，说明事件存在但订阅没收到；
/// 两边都没有，说明这类规则根本不产生事件。两种结论对应完全不同的修法。
fn count_enum_matches(engine: HANDLE, ids: &[u64]) -> u32 {
    if ids.is_empty() {
        return 0;
    }
    unsafe {
        let mut h = HANDLE::default();
        if FwpmFilterCreateEnumHandle0(engine, None, &mut h) != 0 {
            return 0;
        }
        let _ = FwpmFilterDestroyEnumHandle0(engine, h);

        let mut eh = HANDLE::default();
        if FwpmNetEventCreateEnumHandle0(engine, None, &mut eh) != 0 {
            return 0;
        }
        let mut entries: *mut *mut FWPM_NET_EVENT1 = std::ptr::null_mut();
        let mut n = 0u32;
        let rc = FwpmNetEventEnum1(engine, eh, 256, &mut entries, &mut n);
        let mut hits = 0u32;
        if rc == 0 && !entries.is_null() {
            for i in 0..n as usize {
                let ev = *entries.add(i);
                if ev.is_null() {
                    continue;
                }
                let e = &*ev;
                if e.r#type != FWPM_NET_EVENT_TYPE_CLASSIFY_DROP {
                    continue;
                }
                let cd = e.Anonymous.classifyDrop;
                if cd.is_null() {
                    continue;
                }
                if ids.contains(&(*cd).filterId) {
                    hits += 1;
                }
            }
            FwpmFreeMemory0(&mut entries as *mut _ as *mut *mut core::ffi::c_void);
        }
        let _ = FwpmNetEventDestroyEnumHandle0(engine, eh);
        hits
    }
}

/// 删掉上次异常退出遗留的规则（按显示名前缀）。
///
/// 普通会话的规则不会随进程消失，崩溃或被强杀就会留在系统里，
/// 表现是「游戏一直连不上网，但界面上没有开关可关」。启动时扫一遍是必要的兜底。
fn sweep_stale_filters(engine: HANDLE) -> u32 {
    unsafe {
        let mut h = HANDLE::default();
        if FwpmFilterCreateEnumHandle0(engine, None, &mut h) != 0 {
            return 0;
        }
        let mut entries: *mut *mut FWPM_FILTER0 = std::ptr::null_mut();
        let mut n = 0u32;
        let rc = FwpmFilterEnum0(engine, h, 512, &mut entries, &mut n);
        let mut removed = 0u32;
        if rc == 0 && !entries.is_null() {
            for i in 0..n as usize {
                let f = *entries.add(i);
                if f.is_null() {
                    continue;
                }
                let name = (*f).displayData.name;
                if name.is_null() {
                    continue;
                }
                let len = (0..256)
                    .find(|i| *name.0.add(*i) == 0)
                    .unwrap_or(0);
                let text = String::from_utf16_lossy(std::slice::from_raw_parts(name.0, len));
                if text.starts_with(RULE_NAME) && FwpmFilterDeleteById0(engine, (*f).filterId) == 0 {
                    removed += 1;
                }
            }
            FwpmFreeMemory0(&mut entries as *mut _ as *mut *mut core::ffi::c_void);
        }
        let _ = FwpmFilterDestroyEnumHandle0(engine, h);
        removed
    }
}

pub fn run_guard(exe: &str, args: &[String], no_block: bool, ordinary: bool, monitor: bool) -> i32 {
    unsafe {
        // 1. 打开会话。动态会话退出自动清理规则，但实测它建的规则不产生 net event；
        //    `--rule-session ordinary` 用普通会话，规则要显式删，退出前由本程序负责。
        let flags = if ordinary { 0 } else { FWPM_SESSION_FLAG_DYNAMIC };
        let session = FWPM_SESSION0 { flags, ..Default::default() };
        let mut engine = HANDLE::default();
        let rc = FwpmEngineOpen0(
            PCWSTR::null(),
            RPC_C_AUTHN_WINNT,
            None,
            Some(&session),
            &mut engine,
        );
        if rc != 0 {
            println!("[guard] 打开引擎失败 {}", err_text(rc));
            return 1;
        }
        println!(
            "[guard] {}会话已建立",
            if ordinary { "普通" } else { "动态" }
        );
        if ordinary {
            // 普通会话的规则不会自动消失，启动时先扫一遍上次遗留的
            let n = sweep_stale_filters(engine);
            if n > 0 {
                println!("[guard] 清理上次遗留规则 {n} 条");
            }
        }

        // 2. 取 appId（blob 由 WFP 分配，交给 FwpmFilterAdd0 前不能释放）
        let w = wide(exe);
        let mut app_id: *mut FWP_BYTE_BLOB = std::ptr::null_mut();
        let rc = FwpmGetAppIdFromFileName0(PCWSTR(w.as_ptr()), &mut app_id);
        if rc != 0 {
            println!("[guard] 取 appId 失败 {}", err_text(rc));
            FwpmEngineClose0(engine);
            return 1;
        }
        println!("[guard] 目标 appId 已解析（{} 字节）", (*app_id).size);
        println!("[guard] 规范化路径: {}", dump_blob(app_id));

        // 3. 建两条规则：v4 / v6，条件 = appId 匹配 且 不含回环标志
        let mut ok = if no_block { 1 } else { 0 };
        let mut filter_ids: Vec<u64> = Vec::new();
        if no_block { println!("[guard] --no-block：跳过规则，仅验证会话与落盘"); }
        for (name, layer) in if no_block { Vec::new() } else { vec![
            ("IPv4", FWPM_LAYER_ALE_AUTH_CONNECT_V4),
            ("IPv6", FWPM_LAYER_ALE_AUTH_CONNECT_V6),
        ] } {
            let mut conds: Vec<FWPM_FILTER_CONDITION0> = Vec::new();

            let mut c1: FWPM_FILTER_CONDITION0 = std::mem::zeroed();
            c1.fieldKey = FWPM_CONDITION_ALE_APP_ID;
            c1.matchType = FWP_MATCH_EQUAL;
            c1.conditionValue.r#type = FWP_BYTE_BLOB_TYPE;
            c1.conditionValue.Anonymous.byteBlob = app_id;
            conds.push(c1);

            // 回环放行：不是加 PERMIT 覆盖 BLOCK，而是让 BLOCK 自己跳过回环。
            let mut c2: FWPM_FILTER_CONDITION0 = std::mem::zeroed();
            c2.fieldKey = FWPM_CONDITION_FLAGS;
            c2.matchType = FWP_MATCH_FLAGS_NONE_SET;
            c2.conditionValue.r#type = FWP_UINT32;
            c2.conditionValue.Anonymous.uint32 = FWP_CONDITION_FLAG_IS_LOOPBACK;
            conds.push(c2);

            let mut filter: FWPM_FILTER0 = std::mem::zeroed();
            // WFP 要求 displayData.name 非空，否则返回 FWP_E_NULL_DISPLAY_NAME
            let mut disp_name = wide("YouGuan net guard");
            filter.displayData.name = windows::core::PWSTR(disp_name.as_mut_ptr());
            filter.layerKey = layer;
            // 监测模式建 PERMIT：不改变连通性，但让「被放行的连接」也产生事件。
            // 拦截模式建 BLOCK。同一子层内 BLOCK 优先于 PERMIT，两者共存时仍然拦得住。
            filter.action.r#type = if monitor { FWP_ACTION_PERMIT } else { FWP_ACTION_BLOCK };
            filter.numFilterConditions = conds.len() as u32;
            filter.filterCondition = conds.as_mut_ptr();

            let mut id: u64 = 0;
            let rc = FwpmFilterAdd0(engine, &filter, None, Some(&mut id));
            if rc == 0 {
                ok += 1;
                filter_ids.push(id);
                println!("[guard] {name} 规则已建立，filterId = {id}");
            } else {
                println!("[guard] {name} 建规则失败 {}", err_text(rc));
                if rc == 5 {
                    println!("[guard] 结论：建过滤器需要管理员权限");
                }
            }
        }

        if ok == 0 {
            println!("[guard] 没有任何规则生效，放弃启动子进程");
            FwpmEngineClose0(engine);
            return 2;
        }

        // 3.5 订阅网络事件：被规则丢弃的连接会以事件形式回来
        let session = Session::new(exe, &dump_blob(app_id));
        // 只把命中本轮 filterId 的 drop 当作自己的记录，避免把系统其他规则的
        // 丢包算进来（那些事件同样会送到回调，但 filterId 不同）
        session.counts.expect(&filter_ids);
        let ctx = &session as *const Session as *const std::ffi::c_void;
        let sink = EventSink::open(ctx);
        if sink.is_active() {
            println!("[guard] 事件订阅已建立");
        } else {
            println!("[guard] 事件订阅未建立（收集不到拒绝记录）");
        }

        // 4. 启动子进程并等待
        println!("[guard] 启动子进程: {exe}");
        let mut cmd = std::process::Command::new(exe);
        cmd.args(args);
        let status = cmd.status();

        // 等事件队列排空再退订。
        // WFP 的事件是异步投递的：子进程一退出就 unsubscribe，最后几个事件会丢在队列里。
        // 用「计数不再增长」判定排空，比固定 sleep 更可靠。
        // 下界传 0（拦截期间的条数事先不可知），靠静默窗口 + 上限兜底。
        // 实测投递延迟可超过 400ms，静默窗口取 500ms 且最多等 8 秒。
        let _ = crate::record::wait_settle(&session, 0, 8000, 500);

        let c = &session.counts;
        let (raw, drops, matched) = (c.get(&c.raw), c.get(&c.drops), c.get(&c.matched));
        // 枚举同一时间窗：有事件说明只是没送达，没事件说明这类规则压根不产生事件
        let enum_hits = count_enum_matches(engine, &filter_ids);
        println!(
            "[guard] 事件统计 raw={raw} drops={drops} matched={matched} 枚举命中={enum_hits}"
        );

        // 先退订再关规则会话：否则最后几个事件可能在关闭过程中丢失
        sink.close();

        // 显式删规则。动态会话本就随引擎关闭消失，多删一次无害；
        // 普通会话必须删，否则会留在系统里。
        let mut del_fail = 0;
        for id in &filter_ids {
            let rc = FwpmFilterDeleteById0(engine, *id);
            if rc != 0 {
                del_fail += 1;
                println!("[guard] 删除规则 {id} 失败 {}", err_text(rc));
            }
        }
        if !filter_ids.is_empty() {
            println!(
                "[guard] 规则已撤销 {} 条{}",
                filter_ids.len() - del_fail,
                if del_fail > 0 { "（有失败，见上）" } else { "" }
            );
        }

        // 5. 关闭会话即撤销规则（动态会话的关键性质）
        let rc = FwpmEngineClose0(engine);
        println!("[guard] 会话关闭 {}，规则随之撤销", err_text(rc));

        // 6. 落盘
        let (count, dropped) = session.count();
        match session.write_jsonl(&default_dir()) {
            Ok(p) => println!("[guard] 记录已写入 {} （{count} 条，丢弃 {dropped} 条）", p.display()),
            Err(e) => println!("[guard] 记录落盘失败: {e}"),
        }

        match status {
            Ok(s) => {
                println!("[guard] 子进程退出码: {:?}", s.code());
                0
            }
            Err(e) => {
                println!("[guard] 启动失败: {e}");
                3
            }
        }
    }
}

fn dump_blob(blob: *mut FWP_BYTE_BLOB) -> String {
    unsafe {
        if blob.is_null() || (*blob).data.is_null() {
            return "<空>".into();
        }
        let units = std::slice::from_raw_parts(
            (*blob).data as *const u16,
            (*blob).size as usize / 2,
        );
        let end = units.iter().position(|u| *u == 0).unwrap_or(units.len());
        String::from_utf16_lossy(&units[..end])
    }
}

pub(crate) fn blob_to_string(blob: *mut FWP_BYTE_BLOB) -> String {
    dump_blob(blob)
}

fn blob_text(blob: &FWP_BYTE_BLOB) -> String {
    if blob.data.is_null() || blob.size == 0 {
        return String::new();
    }
    unsafe {
        let units =
            std::slice::from_raw_parts(blob.data as *const u16, blob.size as usize / 2);
        let end = units.iter().position(|u| *u == 0).unwrap_or(units.len());
        String::from_utf16_lossy(&units[..end])
    }
}

/// WFP 事件回调：被规则丢弃的连接会走到这里。
/// `FWPM_NET_EVENT_HEADER1` 自带 `appId`，归属不需要靠 PID 反查。
/// 事件订阅的载体：独立的**普通**（非动态）会话。
///
/// 为什么不能复用规则会话：`FwpmEngineSetOption0` 在动态会话里会直接返回
/// `FWP_E_DYNAMIC_SESSION_IN_PROGRESS`（微软文档明确写了这条）；而订阅虽然返回成功，
/// 却收不到动态会话里规则产生的事件——表现为「规则拦住了、记录 0 条」。
///
/// 于是拆成两个会话：规则留在动态会话（退出自动清理），选项与订阅放在普通会话。
pub(crate) struct EventSink {
    engine: HANDLE,
    sub: HANDLE,
    active: bool,
    /// 是否由自己打开。复用调用方会话时为 false，close 时不能关对方的引擎。
    owns_engine: bool,
}

impl EventSink {
    pub(crate) fn open(ctx: *const std::ffi::c_void) -> Self {
        unsafe {
            let mut session = FWPM_SESSION0::default(); // flags = 0 → 普通会话
            let mut engine = HANDLE::default();
            // 传可写指针：FwpmEngineOpen0 会把分配到的 sessionKey 填回这个结构。
            // 用全零 GUID 订阅时，语义是"不限定会话"，实测收不到任何事件。
            let rc = FwpmEngineOpen0(
                PCWSTR::null(),
                RPC_C_AUTHN_WINNT,
                None,
                Some(&mut session as *mut _ as *const _),
                &mut engine,
            );
            if rc != 0 {
                println!("[event] 打开事件会话失败 {}", err_text(rc));
                return Self { engine, sub: HANDLE::default(), active: false, owns_engine: false };
            }
            let key = session.sessionKey;
            println!("[event] 事件会话 key = {key:?}");
            let opt = enable_net_event_collection(engine);
            if opt != 0 {
                println!("[event] 开启事件收集失败 {}", err_text(opt));
            }
            match subscribe_drops(engine, key, ctx) {
                Some(sub) => Self { engine, sub, active: true, owns_engine: true },
                None => {
                    println!("[event] 事件订阅失败");
                    let _ = FwpmEngineClose0(engine);
                    Self { engine: HANDLE::default(), sub: HANDLE::default(), active: false, owns_engine: false }
                }
            }
        }
    }

    pub(crate) fn is_active(&self) -> bool {
        self.active
    }

    pub(crate) fn close(self) {
        unsafe {
            if self.active {
                let _ = FwpmNetEventUnsubscribe0(self.engine, self.sub);
            }
            if self.owns_engine && !self.engine.is_invalid() {
                let _ = FwpmEngineClose0(self.engine);
            }
        }
    }
}

/// 让 WFP 收集 net events（默认值本来就是 1，这里显式保证）。
///
/// 注意：只能在非动态会话里调用。返回 0 表示成功。
pub(crate) fn enable_net_event_collection(engine: HANDLE) -> u32 {
    unsafe {
        let mut v: FWP_VALUE0 = std::mem::zeroed();
        v.r#type = FWP_UINT32;
        v.Anonymous.uint32 = 1;
        FwpmEngineSetOption0(engine, FWPM_ENGINE_COLLECT_NET_EVENTS, &v)
    }
}

/// 订阅丢弃事件。`ctx` 原样传给回调（目前是 `Session` 指针）。
///
/// `enumTemplate` 不能传空指针，要给一个 numFilterConditions = 0 的空模板；
/// `sessionKey` 留全零表示「所有会话」，这样动态会话里的规则也在范围内。
pub(crate) fn subscribe_drops(
    engine: HANDLE,
    session_key: windows::core::GUID,
    ctx: *const std::ffi::c_void,
) -> Option<HANDLE> {
    unsafe {
        // enumTemplate 传 NULL = 不做任何过滤，收全部事件（微软文档的基线做法）。
        // 之前传了一个 numFilterConditions=0 的空模板，语义上相近但没验证过。
        let sub = FWPM_NET_EVENT_SUBSCRIPTION0 {
            enumTemplate: std::ptr::null_mut(),
            flags: 0,
            sessionKey: session_key,
        };
        let mut events = HANDLE::default();
        if FwpmNetEventSubscribe0(engine, &sub, Some(on_net_event), Some(ctx), &mut events) == 0 {
            Some(events)
        } else {
            None
        }
    }
}

pub(crate) unsafe extern "system" fn on_net_event(ctx: *mut std::ffi::c_void, event: *const FWPM_NET_EVENT1) {
    if event.is_null() {
        return;
    }
    let e = &*event;
    let session = if ctx.is_null() {
        None
    } else {
        Some(&*(ctx as *const Session))
    };

    if let Some(s) = session {
        s.counts.bump(&s.counts.raw);
    }

    // 订阅读两种事件：DROP（被拦）与 ALLOW（放行）。
    // 只订 DROP 的话，一个不触发拦截的游戏永远没有任何记录，
    // 「监测」就退化成了「拦截日志」。
    let is_drop = e.r#type == FWPM_NET_EVENT_TYPE_CLASSIFY_DROP;
    let is_allow = e.r#type == FWPM_NET_EVENT_TYPE_CLASSIFY_ALLOW;
    if !is_drop && !is_allow {
        return;
    }
    if let Some(s) = session {
        if is_drop {
            s.counts.bump(&s.counts.drops);
        } else {
            s.counts.bump(&s.counts.allows);
        }
    }

    // `FWPM_NET_EVENT1` 的联合体只含 drop 类事件（没有 classifyAllow 字段），
    // 所以这里对 ALLOW 只做计数与打印，用来确认它到底会不会送达。
    let (filter_id, layer_id) = if is_drop {
        let cd = e.Anonymous.classifyDrop;
        if cd.is_null() {
            (0u64, 0u16)
        } else {
            ((*cd).filterId, (*cd).layerId)
        }
    } else {
        // 实测：PERMIT 规则不会产生 CLASSIFY_ALLOW 事件（联合体里也没有对应结构体），
        // 这条分支目前只是留个痕迹，真正的"放行记录"要靠 TCP 表采样。
        println!(
            "[allow] t={} type={} app={}",
            filetime_ms(e.header.timeStamp),
            e.r#type.0,
            blob_text(&e.header.appId)
        );
        (0u64, 0u16)
    };
    let matched = session.map_or(false, |s| s.counts.is_expected(filter_id));
    if let Some(s) = session {
        if matched {
            s.counts.bump(&s.counts.matched);
        }
    }

    let app = blob_text(&e.header.appId);
    let short = app.rsplit('\\').next().unwrap_or(&app).to_string();
    // 归属按 appId 判，不按"谁拦的"判：别的过滤器抢先丢弃时 filterId 对不上，
    // 只看 matched 会把整批事件丢掉。
    let owned = session.map_or(false, |s| s.is_target_app(&app));

    let v4 = e.header.ipVersion.0 == 0;
    let remote = if v4 {
        let b = e.header.Anonymous2.remoteAddrV4.to_be_bytes();
        format!("{}.{}.{}.{}", b[0], b[1], b[2], b[3])
    } else {
        let a = e.header.Anonymous2.remoteAddrV6.byteArray16;
        let segs: Vec<String> = a
            .chunks_exact(2)
            .map(|c| format!("{:x}", u16::from_be_bytes([c[0], c[1]])))
            .collect();
        segs.join(":")
    };
    // 本地地址同样按网络序取字节，理由与远端一致
    let local = if v4 {
        let b = e.header.Anonymous1.localAddrV4.to_be_bytes();
        format!("{}.{}.{}.{}", b[0], b[1], b[2], b[3])
    } else {
        let a = e.header.Anonymous1.localAddrV6.byteArray16;
        a.chunks_exact(2)
            .map(|c| format!("{:x}", u16::from_be_bytes([c[0], c[1]])))
            .collect::<Vec<_>>()
            .join(":")
    };
    let proto = match e.header.ipProtocol {
        6 => "TCP",
        17 => "UDP",
        _ => "?",
    };
    let proto = format!("{proto}{}", if v4 { 4 } else { 6 });

    // 命中事件要把时间、filterId、layerId、appId、协议、地址端口全部打出来，
    // 这些字段是"这条记录属于本规则"的完整证据链，缺一项就无法回溯。
    println!(
        "[event] t={} type={} filter={filter_id} layer={layer_id} matched={matched} own={owned} app={short} {proto} {}:{} → {remote}:{}",
        filetime_ms(e.header.timeStamp),
        e.r#type.0,
        local,
        e.header.localPort,
        e.header.remotePort
    );

    // 记录归属本会话目标程序的事件。
    // 不限于自己那条规则的 filterId：第三方防火墙/系统默认规则先丢的连接，
    // 同样是"这个程序想去哪里"，用户要看的是后者。
    if matched || owned {
        let session = &*(ctx as *const Session);
        // 事件只带 IP。按启动时解析好的表补上主机名，界面才能显示
        // "这是 Unity 的遥测"而不是一串陌生地址。
        let host = crate::record::label_host_of(&remote);
        session.push(Record {
            t_ms: filetime_ms(e.header.timeStamp),
            event: if is_drop { "drop" } else { "allow" },
            proto,
            remote,
            remote_port: e.header.remotePort,
            app,
            result: if is_drop { "拒绝" } else { "已建立" },
            domain: host.map(|h| (h, "反查", "中")),
        });
    }
}

/// FILETIME（1601 起 100ns）→ Unix 毫秒
fn filetime_ms(ft: windows::Win32::Foundation::FILETIME) -> u128 {
    let v = ((ft.dwHighDateTime as u64) << 32) | ft.dwLowDateTime as u64;
    if v == 0 {
        return now_ms();
    }
    // FILETIME 起点是 1601，这里换算到 Unix 毫秒。少减这个偏移会让
    // 记录时间显示成两千多年后，且与枚举输出对不上，排障时会误判成两条事件。
    (v / 10_000).saturating_sub(11_644_473_600_000) as u128
}

/// ETW 权限探测：能否以当前权限启动一个实时会话。
/// 这决定「只观测不拦截」是否需要 UAC。
pub fn run_dns_probe() -> i32 {
    use windows::Win32::System::Diagnostics::Etw::{
        ControlTraceW, StartTraceW, CONTROLTRACE_HANDLE, EVENT_TRACE_CONTROL_STOP,
        EVENT_TRACE_PROPERTIES, EVENT_TRACE_REAL_TIME_MODE,
    };

    let name = "YouGuan-DNS-Probe";
    let name_w = wide(name);
    let prop_size = std::mem::size_of::<EVENT_TRACE_PROPERTIES>();
    let total = prop_size + name_w.len() * 2;
    let mut buf = vec![0u8; total];

    unsafe {
        let p = buf.as_mut_ptr() as *mut EVENT_TRACE_PROPERTIES;
        (*p).Wnode.BufferSize = total as u32;
        (*p).LogFileMode = EVENT_TRACE_REAL_TIME_MODE;
        (*p).LoggerNameOffset = prop_size as u32;
        std::ptr::copy_nonoverlapping(
            name_w.as_ptr() as *const u8,
            buf.as_mut_ptr().add(prop_size),
            name_w.len() * 2,
        );

        let mut handle = CONTROLTRACE_HANDLE::default();
        let rc = StartTraceW(&mut handle, PCWSTR(name_w.as_ptr()), p);
        println!("[dns] StartTraceW({name}) → {}", err_text(rc.0));

        if rc.0 == 0 {
            println!("[dns] 结论：当前权限可以启动 ETW 实时会话，观测可能不需要 UAC");
            let stop = ControlTraceW(handle, PCWSTR(name_w.as_ptr()), p, EVENT_TRACE_CONTROL_STOP);
            println!("[dns] 会话已停止 {}", err_text(stop.0));
            0
        } else {
            if rc.0 == 5 {
                println!("[dns] 结论：启动 ETW 实时会话需要管理员，观测与拦截同样要提权");
            }
            1
        }
    }
}

/// 受控目标：一次 TCP 连接，用来验证规则是否真的拦住。
pub fn run_connect(host: &str, port: u16) -> i32 {
    println!("[connect] {host}:{port}");
    connect_one(host, port, false)
}

/// 一组固定目标的连接自检，用来一次跑完阶段 0 的三条断言：
///   回环放行、公网被拦、直连 IP 被拦。
pub fn run_probe() -> i32 {
    println!("[probe] 受控连接自检");
    println!();
    let a = connect_one("127.0.0.1", 9223, true);
    let b = connect_one("example.com", 443, true);
    let c = connect_one("1.1.1.1", 443, true);
    println!();
    println!("判读：");
    println!("  回环 10061 = 放行但无人监听（正常，说明没被拦）｜10013 = 被拦（回环例外失效）");
    println!("  公网 10013 = 被规则拒绝（预期）｜0 = 没拦住");
    if a == 0 || a == 10061 {
        println!("  结论：回环未被阻断");
    }
    if b != 0 && c != 0 {
        println!("  结论：公网与直连 IP 均不可达");
    }
    0
}

fn connect_one(host: &str, port: u16, label: bool) -> i32 {
    use std::net::{TcpStream, ToSocketAddrs};
    use std::time::Duration;

    if label {
        println!("  {host}:{port}");
    }
    let addrs: Vec<_> = match (host, port).to_socket_addrs() {
        Ok(a) => a.collect(),
        Err(e) => {
            println!("    解析失败: {e}");
            return -1;
        }
    };
    for addr in addrs.iter().take(2) {
        let started = std::time::Instant::now();
        match TcpStream::connect_timeout(addr, Duration::from_secs(3)) {
            Ok(_) => {
                println!("    {addr} 已建立 ({}ms)", started.elapsed().as_millis());
                return 0;
            }
            Err(e) => {
                let code = e.raw_os_error().unwrap_or(0);
                println!(
                    "    {addr} 失败 [{code}] {} ({}ms)",
                    e,
                    started.elapsed().as_millis()
                );
                return code;
            }
        }
    }
    -1
}
