use std::collections::hash_map::DefaultHasher;
use std::env;
use std::hash::{Hash, Hasher};
use std::path::PathBuf;
use std::process::Command;

fn main() {
    tauri_build::build();

    // 仅 Windows 平台编译 jp_launcher.exe；非 Windows 平台跳过
    // （jp_launcher.rs 内用 extern "system" 声明 Win32 API，需要 Windows target）
    let target = env::var("TARGET").unwrap_or_default();
    if target.contains("windows") {
        build_jp_launcher();
        build_net_guard();
    }
}

/// 编译 net_guard（独立 crate）并产出到 `resources/net_guard/net_guard.exe`。
///
/// 为什么要在 build.rs 里编：主 crate 通过 `include_bytes!` 嵌入它，
/// 如果靠人工「记得先 cargo build 再复制」，一旦忘掉，编译期要么报文件不存在，
/// 要么把上一次的旧二进制嵌进去——后者更糟：界面一切正常，行为却是旧的。
///
/// 子 cargo 必须用**独立 target-dir**（放 OUT_DIR 下），否则会与父 cargo
/// 争抢同一个 target 目录的锁，构建直接卡死。
fn build_net_guard() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let guard_dir = manifest_dir.join("net_guard");
    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());
    let dest_dir = manifest_dir.join("resources").join("net_guard");
    let dest = dest_dir.join("net_guard.exe");
    let marker_path = out_dir.join("net_guard.marker");

    println!("cargo:rerun-if-changed=net_guard/src");
    println!("cargo:rerun-if-changed=net_guard/Cargo.toml");
    println!("cargo:rerun-if-changed=net_guard/Cargo.lock");
    // 主 crate 用 include_bytes! 读这个文件：不声明依赖的话，辅助进程更新后
    // 主 crate 不会重编，嵌进去的还是上一版（界面正常、行为是旧的）。
    println!("cargo:rerun-if-changed=resources/net_guard/net_guard.exe");

    // 源码 hash 作 marker：cargo 调用不是确定性的（PE 头带时间戳），
    // 用字节比较会让每次 build.rs 都重写 resources → tauri dev 无限重建。
    let mut hasher = DefaultHasher::new();
    for rel in [
        "Cargo.toml",
        "Cargo.lock",
        "src/main.rs",
        "src/guard.rs",
        "src/record.rs",
        "src/attach.rs",
        "src/ipc.rs",
        "src/selftest.rs",
        "src/diag.rs",
    ] {
        if let Ok(bytes) = std::fs::read(guard_dir.join(rel)) {
            rel.hash(&mut hasher);
            bytes.hash(&mut hasher);
        }
    }
    let current_hash = format!("{:016x}", hasher.finish());

    if std::fs::read_to_string(&marker_path).unwrap_or_default() == current_hash
        && dest.exists()
    {
        return;
    }

    std::fs::create_dir_all(&dest_dir)
        .unwrap_or_else(|e| panic!("failed to create {}: {}", dest_dir.display(), e));

    let target_dir = out_dir.join("net_guard_target");
    let cargo = env::var_os("CARGO").unwrap_or_else(|| "cargo".into());
    let mut cmd = Command::new(cargo);
    cmd.arg("build")
        .arg("--release")
        .arg("--locked")
        .arg("--manifest-path")
        .arg(guard_dir.join("Cargo.toml"))
        .arg("--target-dir")
        .arg(&target_dir);
    // 父 cargo 的环境变量会污染子编译（尤其是 RUSTFLAGS / TARGET_DIR）
    for key in [
        "CARGO_MANIFEST_DIR",
        "CARGO_PKG_NAME",
        "CARGO_PKG_VERSION",
        "CARGO_TARGET_DIR",
        "CARGO_MAKEFLAGS",
        "CARGO_PRIMARY_PACKAGE",
        "CARGO_ENCODED_RUSTFLAGS",
        "RUSTFLAGS",
    ] {
        cmd.env_remove(key);
    }

    let output = cmd
        .output()
        .unwrap_or_else(|e| panic!("failed to invoke cargo for net_guard: {e}"));
    if !output.status.success() {
        panic!(
            "failed to compile net_guard:\nstdout:\n{}\nstderr:\n{}",
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        );
    }

    let built = target_dir.join("release").join("net_guard.exe");
    if !built.exists() {
        panic!("net_guard.exe not found after build: {}", built.display());
    }
    std::fs::copy(&built, &dest)
        .unwrap_or_else(|e| panic!("failed to copy net_guard.exe to resources: {e}"));
    println!("cargo:warning=net_guard.exe updated at {}", dest.display());

    let _ = std::fs::write(&marker_path, &current_hash);
}

/// 编译 jp_launcher.exe 为 x86 binary，输出到 `resources/le/jp_launcher.exe`。
///
/// ## 编译产物路径策略（避免 tauri dev 无限重建）
/// - **编译中间产物**（`.rcgu.o` 等代码生成单元）→ `OUT_DIR/jp_launcher_build/`
///   `OUT_DIR` 位于 `target/debug/build/<hash>/out/`，**不在 tauri dev 监视范围内**
/// - **最终 exe** → `OUT_DIR/jp_launcher.exe`
/// - **分发副本** → `resources/le/jp_launcher.exe`（主 crate 的 `include_bytes!` 在编译时从此路径读取并嵌入主 exe）
///
/// ## 源码 hash marker（避免 rustc 非确定性输出触发无限重建）
/// rustc 编译 binary 时会在 PE 头嵌入时间戳，导致每次编译产物字节都不同。
/// 如果用字节比较决定是否复制到 resources/le/，每次 build.rs 运行都会触发复制
/// → tauri dev 监视器检测到文件变化 → 重建 → 再次运行 build.rs → 无限循环。
///
/// 解决方案：用源码文件的 hash 作为 marker，仅在源码变化时才重新编译和复制。
/// - marker 文件存放在 `OUT_DIR/jp_launcher.marker`（不在监视范围）
/// - marker 内容 = `hash(jp_launcher.rs) + hash(build.rs)`
/// - 若 marker 未变，跳过编译，直接 return（不写任何文件到 resources/le/）
///
/// ## 为什么不直接编译到 resources/le/
/// tauri dev 监视 `src-tauri/` 目录变化触发重建。rustc 编译会生成 `.rcgu.o`
/// 中间文件，每次都不同（含 hash），会导致无限重建循环：
///   编译 → 中间文件变化 → tauri 重建 → 编译 → 中间文件变化 → ...
///
/// ## 前置依赖
/// - `rustup target add i686-pc-windows-msvc`
/// - VS Build Tools 的 x86 CRT（默认随 x64 一起安装）
fn build_jp_launcher() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let src = manifest_dir.join("jp_launcher.rs");
    let build_rs = manifest_dir.join("build.rs");
    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());
    // rustc 中间产物（.rcgu.o 等）目录，必须不在 tauri dev 监视范围内
    let build_tmp_dir = out_dir.join("jp_launcher_build");
    // 最终 exe 在 OUT_DIR 中（用于读取字节后复制到 resources）
    let exe_in_out = out_dir.join("jp_launcher.exe");
    // 分发路径：主 crate 的 include_bytes! 在编译时从此路径读取
    let resources_le_dir = manifest_dir.join("resources").join("le");
    let exe_in_resources = resources_le_dir.join("jp_launcher.exe");
    // marker 文件：记录上次成功构建的源码 hash
    let marker_path = out_dir.join("jp_launcher.marker");

    // 源码变更时重新编译（cargo 层面的 rerun-if-changed）
    println!("cargo:rerun-if-changed=jp_launcher.rs");

    // 1. 计算源码 hash（jp_launcher.rs + build.rs）
    //    build.rs 也纳入 hash，因为编译参数变化需要重新编译
    let src_bytes = std::fs::read(&src)
        .unwrap_or_else(|e| panic!("failed to read {}: {}", src.display(), e));
    let build_rs_bytes = std::fs::read(&build_rs).unwrap_or_default();
    let current_hash = {
        let mut hasher = DefaultHasher::new();
        src_bytes.hash(&mut hasher);
        build_rs_bytes.hash(&mut hasher);
        format!("{:016x}", hasher.finish())
    };

    // 2. 检查 marker：源码未变化且分发文件存在时，跳过编译
    let stored_hash = std::fs::read_to_string(&marker_path).unwrap_or_default();
    if stored_hash == current_hash && exe_in_resources.exists() {
        // 源码未变化，且 resources/le/jp_launcher.exe 已存在，跳过
        return;
    }

    // 确保目录存在
    std::fs::create_dir_all(&build_tmp_dir)
        .unwrap_or_else(|e| panic!("failed to create {}: {}", build_tmp_dir.display(), e));
    std::fs::create_dir_all(&resources_le_dir)
        .unwrap_or_else(|e| panic!("failed to create {}: {}", resources_le_dir.display(), e));

    // 优先使用 cargo 配置的 rustc，确保与主 crate 工具链一致
    let rustc = env::var_os("RUSTC").unwrap_or_else(|| "rustc".into());

    // 清理 OUT_DIR 中的旧产物
    let _ = std::fs::remove_file(&exe_in_out);

    // 编译参数：
    // - --edition=2021: 与主 crate 一致
    // - --crate-type=bin: 可执行文件
    // - -C opt-level=3: 优化体积和性能
    // - -C panic=abort: 减小 binary 体积（不需要 unwind）
    // - -C strip=symbols: 去除符号表
    // - -C lto=yes: 链接时优化，进一步减小体积
    // - --target i686-pc-windows-msvc: x86 架构（匹配 LE DLL）
    // - --out-dir: rustc 中间产物（.rcgu.o）输出目录，避免污染 resources/le/
    // - -o: 最终 exe 路径
    let output = Command::new(rustc)
        .arg("--edition=2021")
        .arg("--crate-type=bin")
        .arg("--crate-name=jp_launcher")
        .arg("-C")
        .arg("opt-level=3")
        .arg("-C")
        .arg("panic=abort")
        .arg("-C")
        .arg("strip=symbols")
        .arg("-C")
        .arg("lto=yes")
        .arg("--target")
        .arg("i686-pc-windows-msvc")
        .arg("--out-dir")
        .arg(&build_tmp_dir)
        .arg("-o")
        .arg(&exe_in_out)
        .arg(&src)
        .output()
        .unwrap_or_else(|e| panic!("failed to invoke rustc for jp_launcher: {}", e));

    if !output.status.success() {
        panic!(
            "failed to compile jp_launcher.rs:\n\
             HINT: 确保已安装 x86 target: `rustup target add i686-pc-windows-msvc`\n\
             stdout:\n{}\n\
             stderr:\n{}",
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        );
    }

    if !exe_in_out.exists() {
        panic!(
            "jp_launcher.exe not found after rustc succeeded (expected at {})",
            exe_in_out.display()
        );
    }

    // 3. 复制到 resources/le/（源码已变化，必须更新）
    let new_bytes = std::fs::read(&exe_in_out)
        .unwrap_or_else(|e| panic!("failed to read {}: {}", exe_in_out.display(), e));
    std::fs::write(&exe_in_resources, &new_bytes).unwrap_or_else(|e| {
        panic!(
            "failed to write {}: {}",
            exe_in_resources.display(),
            e
        )
    });
    println!(
        "cargo:warning=jp_launcher.exe updated at {}",
        exe_in_resources.display()
    );

    // 4. 更新 marker（记录本次构建的源码 hash）
    std::fs::write(&marker_path, &current_hash)
        .unwrap_or_else(|e| panic!("failed to write marker {}: {}", marker_path.display(), e));
}
