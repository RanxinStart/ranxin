//! Data.wolf 归档识别（按公开资料实现的**能力边界**，不是完整解包器）
//!
//! 【按公开格式规范实现，无真实样本，未真机验证】
//! 公开资料（DXArchive / Xentax wiki、社区解包工具说明）指出：
//! - Wolf RPG Editor 的 `Data.wolf` 通常是 DXArchive（DXLibrary）容器；
//! - 头 4 字节为 `DX` + u16 版本（早期版本头被按每游戏口令异或）；
//! - 文件名表在文件尾，≥v5 带相位解密，v8 还有 Huffman + LZ 解压；
//! - 文件体按 `DataSize % 密钥长度` 相位异或，密钥随游戏而变。
//!
//! 因此**只有口令/密钥已知时才能正确还原**。本插件不掌握密钥，也没有本机样本，
//! 拒绝猜测布局与字节：`inspect` 只做安全的头识别，`open` 明确返回
//! `UNSUPPORTED_VARIANT`，由调用方回落到 `Data/` 松散文本通道。

use std::fs;
use std::io::Read;
use std::path::Path;

use serde_json::json;
use youguan_plugin_sdk as sdk;

/// 安全的头识别结果。不解析任何偏移，避免把猜测当事实。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Kind {
    /// 首字节为 `DX`，后跟 u16 版本号。
    Dxa { version: u16, raw_prefix: String },
    /// 不是已知 magic。
    Unknown { magic: String },
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect::<Vec<_>>().join(" ")
}

/// 只读文件头做识别。文件过小、读取失败都按 Unknown 处理，不抛异常给上层。
pub fn inspect(path: &Path) -> Result<Kind, sdk::RpcError> {
    let mut file = fs::File::open(path)
        .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("打开归档失败 {}: {e}", path.display())))?;
    let mut head = [0u8; 16];
    let n = file
        .read(&mut head)
        .map_err(|e| sdk::RpcError::new(sdk::E_IO, format!("读取归档头失败 {}: {e}", path.display())))?;
    if n < 4 {
        return Ok(Kind::Unknown { magic: hex(&head[..n]) });
    }
    if &head[0..2] != b"DX" {
        return Ok(Kind::Unknown { magic: hex(&head[..n]) });
    }
    let version = u16::from_le_bytes([head[2], head[3]]);
    Ok(Kind::Dxa { version, raw_prefix: hex(&head[..n]) })
}

/// 尝试解析归档条目。**当前总是以 UNSUPPORTED_VARIANT 返回**：
/// DXArchive 需要每游戏口令派生密钥（v8 还需 Huffman+LZ），本插件无密钥、无样本，
/// 不做猜测。返回类型是 `Vec<ArchiveEntry>` 以便将来支持时保持调用点不变。
pub fn open(path: &Path) -> Result<Vec<sdk::ArchiveEntry>, sdk::RpcError> {
    match inspect(path)? {
        Kind::Dxa { version, raw_prefix } => Err(sdk::RpcError::with_detail(
            sdk::E_UNSUPPORTED_VARIANT,
            format!(
                "Data.wolf 识别为 DXArchive v{version}（Wolf RPG Editor 常见归档）：文件名表需按每游戏口令派生密钥解密（v8 还含 Huffman+LZ 解压），文件体按 DataSize % 密钥长相位 XOR。公开资料不足以在不知密钥时正确还原，拒绝猜测解析"
            ),
            json!({
                "variant": format!("dxa-v{version}"),
                "magic": "DX",
                "rawPrefix": raw_prefix,
                "hint": "先用该游戏对应的外部解包工具把 .sn/.txt 解到 Data/ 目录，再用本插件的 collect/apply"
            }),
        )),
        Kind::Unknown { magic } => Err(sdk::RpcError::with_detail(
            sdk::E_UNSUPPORTED_VARIANT,
            "Data.wolf 头不是公开资料中的 DXArchive magic，拒绝猜测解析",
            json!({
                "magic": magic,
                "hint": "本插件只识别 DXArchive；其它变体请先用外部工具解包到 Data/ 目录"
            }),
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> std::path::PathBuf {
        let p = std::env::temp_dir().join(format!("wolf-archive-{}-{}", std::process::id(), name));
        let _ = fs::remove_file(&p);
        p
    }

    #[test]
    fn inspect_recognizes_dxa_v8_header() {
        let p = tmp("v8");
        fs::write(&p, [b'D', b'X', 0x08, 0x00, 0, 0, 0, 0]).unwrap();
        assert_eq!(
            inspect(&p).unwrap(),
            Kind::Dxa { version: 8, raw_prefix: "44 58 08 00 00 00 00 00".into() }
        );
        let _ = fs::remove_file(&p);
    }

    #[test]
    fn inspect_reports_unknown_magic() {
        let p = tmp("unknown");
        fs::write(&p, b"\x89PNG\r\n\x1a\nmore").unwrap();
        match inspect(&p).unwrap() {
            Kind::Unknown { magic } => assert!(magic.starts_with("89 50 4e 47")),
            other => panic!("期望 Unknown，实际 {other:?}"),
        }
        let _ = fs::remove_file(&p);
    }

    #[test]
    fn inspect_handles_truncated_file() {
        let p = tmp("short");
        fs::write(&p, b"DX").unwrap();
        assert_eq!(inspect(&p).unwrap(), Kind::Unknown { magic: "44 58".into() });
        let _ = fs::remove_file(&p);
    }

    #[test]
    fn open_returns_unsupported_variant_instead_of_guessing() {
        let p = tmp("open");
        fs::write(&p, [b'D', b'X', 0x08, 0x00]).unwrap();
        let err = open(&p).unwrap_err();
        assert_eq!(err.code, sdk::E_UNSUPPORTED_VARIANT);
        assert_eq!(err.detail.unwrap()["variant"], "dxa-v8");
        let _ = fs::remove_file(&p);
    }
}
