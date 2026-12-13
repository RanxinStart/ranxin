//! 从 `.rvdata2` 的 Marshal 树里取文本
//!
//! 两条通道，用途不同：
//!
//! **事件通道**（`extract_from_list` / `extract_from_root`）——正文在这里。
//! 口径与 MTool 的 RGSS 通道一致：
//! - `401`（显示文章）连续行合并成一段，用 `\n` 连接
//! - `405`（滚动文字）同上，但**不与 401 合并**（两者是不同的窗口）
//! - `102`（显示选项）取选项列表里的每一项
//! - `320` / `322` / `323` 取改名 / 昵称 / 简介
//!
//! **数据表通道**（`extract_database`）——道具名、技能名、状态说明、术语表。
//! 按 `RPG::` 类名白名单取字段，不做通用遍历：插件塞进 `@note` 的自定义结构
//! 数量无上限，通用遍历会把编辑器配置也当成玩家可见文本。
//!
//! 保留原始控制码（`\c[6]` 之类），不在这一层做归一化 —— key 规范是翻译层的事。

use crate::marshal::Value;

#[derive(Debug, Clone)]
pub struct Item {
    /// 事件指令码；数据表条目固定为 0（用 `field` 区分）
    pub code: i64,
    /// 字段名：`message` / `choice` / `name` / `description` / `terms.basic` ……
    pub field: String,
    pub text: String,
    pub source: String,
}

impl Item {
    fn new(code: i64, field: &str, text: String, source: &str) -> Self {
        Self { code, field: field.to_string(), text, source: source.to_string() }
    }
}

fn push(out: &mut Vec<Item>, code: i64, field: &str, text: Option<String>, source: &str) {
    if let Some(t) = text {
        if !t.trim().is_empty() {
            out.push(Item::new(code, field, t, source));
        }
    }
}

// ── 事件通道 ───────────────────────────────────────────────────────

fn is_event_command(v: &Value) -> bool {
    matches!(v.class_of(), Some(c) if c.contains("EventCommand"))
        && v.field("code").and_then(|x| x.as_int()).is_some()
}

/// 收集所有「事件指令列表」。命中 `list` 后不再往里递归（RM 的指令表是平的）。
pub fn collect_lists<'a>(node: &'a Value, out: &mut Vec<&'a Vec<Value>>, depth: usize) {
    if depth > 40 {
        return;
    }
    match node {
        Value::Obj { ivars, .. } => {
            for (k, v) in ivars {
                if k == "list" {
                    if let Some(arr) = v.as_array() {
                        if arr.first().map(is_event_command).unwrap_or(false) {
                            out.push(arr);
                            continue;
                        }
                    }
                }
                collect_lists(v, out, depth + 1);
            }
        }
        Value::Array(a) => {
            for x in a {
                collect_lists(x, out, depth + 1);
            }
        }
        Value::Map(m) => {
            for (_, v) in m {
                collect_lists(v, out, depth + 1);
            }
        }
        _ => {}
    }
}

fn param_text(cmd: &Value, index: usize) -> Option<String> {
    let p = cmd.field("parameters")?.as_array()?;
    p.get(index)?.text()
}

fn code_of(cmd: &Value) -> i64 {
    cmd.field("code").and_then(|v| v.as_int()).unwrap_or(-1)
}

pub fn extract_from_list(list: &[Value], source: &str, out: &mut Vec<Item>) {
    let mut i = 0usize;
    while i < list.len() {
        let code = code_of(&list[i]);

        // 显示文章 / 滚动文字：连续同码合并
        if code == 401 || code == 405 {
            let mut buf: Vec<String> = Vec::new();
            while i < list.len() && code_of(&list[i]) == code {
                if let Some(t) = param_text(&list[i], 0) {
                    buf.push(t);
                }
                i += 1;
            }
            if !buf.is_empty() {
                let field = if code == 401 { "message" } else { "scroll" };
                push(out, code, field, Some(buf.join("\n")), source);
            }
            continue;
        }

        // 显示选项：参数 0 是选项字符串数组
        if code == 102 {
            if let Some(Value::Array(choices)) = list[i]
                .field("parameters")
                .and_then(|v| v.as_array())
                .and_then(|p| p.first())
            {
                for c in choices {
                    push(out, code, "choice", c.text(), source);
                }
            }
        }

        // 320 改名字 / 322 改昵称 / 323 改简介：参数 1 是文本
        if code == 320 || code == 322 || code == 323 {
            let field = match code {
                320 => "actor_name",
                322 => "actor_nickname",
                _ => "actor_profile",
            };
            push(out, code, field, param_text(&list[i], 1), source);
        }

        i += 1;
    }
}

pub fn extract_from_root(root: &Value, source: &str, out: &mut Vec<Item>) -> usize {
    let mut lists: Vec<&Vec<Value>> = Vec::new();
    collect_lists(root, &mut lists, 0);
    for l in &lists {
        extract_from_list(l, source, out);
    }
    lists.len()
}

// ── 数据表通道 ─────────────────────────────────────────────────────

/// 按类名给字段白名单。**只收玩家能看到的字段**：
/// `note`（插件配置）、`@id`、坐标轴之类一律不进，否则会把编辑器数据当正文。
fn fields_for_class(class: &str) -> &'static [&'static str] {
    match class {
        "RPG::Actor" => &["name", "nickname", "profile"],
        "RPG::Class" => &["name"],
        "RPG::Skill" => &["name", "description", "message1", "message2"],
        "RPG::Item" | "RPG::Weapon" | "RPG::Armor" => &["name", "description"],
        "RPG::Enemy" => &["name"],
        "RPG::Troop" => &["name"],
        "RPG::State" => &["name", "message1", "message2", "message3", "message4"],
        "RPG::CommonEvent" => &["name"],
        "RPG::MapInfo" => &["name"],
        // RPG::Animation / Tileset 只出现在编辑器里，不收
        _ => &[],
    }
}

fn array_of_text(v: Option<&Value>) -> Vec<String> {
    match v.and_then(|x| x.as_array()) {
        Some(a) => a.iter().filter_map(|x| x.text()).collect(),
        None => Vec::new(),
    }
}

/// `RPG::System`：术语表、货币单位、属性/类型名，以及（可选的）变量名与开关名。
///
/// 变量名/开关名在 VX Ace 里是开发者内部命名（`変数1`、`スイッチ2`），
/// 玩家基本看不到，默认不收 —— 与 MV/MZ 通道的判断保持一致。
fn extract_system(node: &Value, source: &str, include_names: bool, out: &mut Vec<Item>) {
    push(out, 0, "game_title", node.field("game_title").and_then(|v| v.text()), source);
    push(out, 0, "currency_unit", node.field("currency_unit").and_then(|v| v.text()), source);

    for f in ["elements", "skill_types", "weapon_types", "armor_types"] {
        for t in array_of_text(node.field(f)) {
            push(out, 0, f, Some(t), source);
        }
    }

    // @terms 有两副面孔，都得认：
    //   - 多数工程里是 Hash（key 为 Symbol：basic / commands / params / …）
    //   - VX Ace 手册式工程里是 `RPG::System::Terms` 对象，ivar 名就是分组名
    // 早期只判了 Hash，结果术语表一条都取不到（实测该游戏 terms 是对象）。
    if let Some(terms) = node.field("terms") {
        let groups: Vec<(String, &Value)> = match terms {
            Value::Map(m) => m
                .iter()
                .filter_map(|(k, v)| k.text().map(|g| (g, v)))
                .collect(),
            Value::Obj { ivars, .. } => {
                ivars.iter().map(|(k, v)| (k.clone(), v)).collect()
            }
            _ => Vec::new(),
        };
        for (group, v) in groups {
            if group.is_empty() {
                continue;
            }
            let field = format!("terms.{group}");
            for t in array_of_text(Some(v)) {
                push(out, 0, &field, Some(t), source);
            }
        }
    }

    if include_names {
        for (f, field) in [("variables", "variable"), ("switches", "switch")] {
            let arr = array_of_text(node.field(f));
            for (i, t) in arr.into_iter().enumerate() {
                // 索引 0 是 RM 的占位项，永远是空串
                if i == 0 && t.is_empty() {
                    continue;
                }
                push(out, 0, field, Some(t), source);
            }
        }
    }
}

fn walk_db(node: &Value, source: &str, include_names: bool, out: &mut Vec<Item>, depth: usize) {
    if depth > 40 {
        return;
    }
    match node {
        Value::Obj { class, ivars } => {
            if class == "RPG::System" {
                extract_system(node, source, include_names, out);
            } else {
                for f in fields_for_class(class) {
                    push(out, 0, f, node.field(f).and_then(|v| v.text()), source);
                }
            }
            for (k, v) in ivars {
                // list 里的 EventCommand 由事件通道处理，这里跳掉避免重复
                if k == "list" {
                    continue;
                }
                walk_db(v, source, include_names, out, depth + 1);
            }
        }
        Value::Array(a) => {
            for x in a {
                walk_db(x, source, include_names, out, depth + 1);
            }
        }
        Value::Map(m) => {
            for (_, v) in m {
                walk_db(v, source, include_names, out, depth + 1);
            }
        }
        _ => {}
    }
}

pub fn extract_database(root: &Value, source: &str, include_names: bool, out: &mut Vec<Item>) {
    walk_db(root, source, include_names, out, 0);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cmd(code: i64, params: Vec<Value>) -> Value {
        Value::Obj {
            class: "RPG::EventCommand".to_string(),
            ivars: vec![
                ("code".to_string(), Value::Int(code)),
                ("parameters".to_string(), Value::Array(params)),
            ],
        }
    }

    fn text(s: &str) -> Value {
        Value::Str(s.as_bytes().to_vec())
    }

    #[test]
    fn merges_consecutive_401_but_not_405() {
        let list = vec![
            cmd(401, vec![text("一行目")]),
            cmd(401, vec![text("二行目")]),
            cmd(405, vec![text("滚动一")]),
            cmd(405, vec![text("滚动二")]),
        ];
        let mut out = Vec::new();
        extract_from_list(&list, "Data/Map001.rvdata2", &mut out);
        assert_eq!(out.len(), 2);
        assert_eq!(out[0].text, "一行目\n二行目");
        assert_eq!(out[0].field, "message");
        assert_eq!(out[1].text, "滚动一\n滚动二");
        assert_eq!(out[1].field, "scroll");
    }

    #[test]
    fn choices_blank_and_empty_are_skipped() {
        let list = vec![
            cmd(102, vec![Value::Array(vec![text("はい"), text(""), text("いいえ")])]),
            cmd(401, vec![text("   ")]),
            cmd(401, vec![text("本文")]),
        ];
        let mut out = Vec::new();
        extract_from_list(&list, "x", &mut out);
        let choices: Vec<_> = out.iter().filter(|i| i.field == "choice").collect();
        assert_eq!(choices.len(), 2);
        assert_eq!(out.iter().filter(|i| i.field == "message").count(), 1);
    }

    #[test]
    fn terms_as_object_is_recognised() {
        // 实测工程里 @terms 是 RPG::System::Terms 对象而不是 Hash
        let sys = Value::Obj {
            class: "RPG::System".to_string(),
            ivars: vec![
                ("game_title".to_string(), text("タイトル")),
                (
                    "terms".to_string(),
                    Value::Obj {
                        class: "RPG::System::Terms".to_string(),
                        ivars: vec![(
                            "basic".to_string(),
                            Value::Array(vec![text("レベル"), text("HP")]),
                        )],
                    },
                ),
            ],
        };
        let mut out = Vec::new();
        extract_database(&sys, "Data/System.rvdata2", false, &mut out);
        assert!(out.iter().any(|i| i.field == "game_title"));
        let terms: Vec<_> = out.iter().filter(|i| i.field == "terms.basic").collect();
        assert_eq!(terms.len(), 2);
    }

    #[test]
    fn terms_as_hash_is_recognised_too() {
        let sys = Value::Obj {
            class: "RPG::System".to_string(),
            ivars: vec![(
                "terms".to_string(),
                Value::Map(vec![(
                    Value::Sym("commands".to_string()),
                    Value::Array(vec![text("戦う")]),
                )]),
            )],
        };
        let mut out = Vec::new();
        extract_database(&sys, "Data/System.rvdata2", false, &mut out);
        assert_eq!(out.iter().filter(|i| i.field == "terms.commands").count(), 1);
    }

    #[test]
    fn database_fields_follow_whitelist() {
        let item = Value::Obj {
            class: "RPG::Item".to_string(),
            ivars: vec![
                ("name".to_string(), text("ポーション")),
                ("description".to_string(), text("回復する")),
                // note 是插件配置，绝不能被当正文
                ("note".to_string(), text("<CustomSetting: 42>")),
            ],
        };
        let mut out = Vec::new();
        extract_database(&item, "Data/Items.rvdata2", false, &mut out);
        assert_eq!(out.len(), 2);
        assert!(out.iter().all(|i| i.field != "note"));
    }

    #[test]
    fn system_names_are_opt_in() {
        let sys = Value::Obj {
            class: "RPG::System".to_string(),
            ivars: vec![
                ("switches".to_string(), Value::Array(vec![text(""), text("スイッチ1")])),
                ("variables".to_string(), Value::Array(vec![text(""), text("変数1")])),
            ],
        };
        let mut out = Vec::new();
        extract_database(&sys, "x", false, &mut out);
        assert!(out.is_empty(), "默认不应收变量名/开关名");

        let mut out2 = Vec::new();
        extract_database(&sys, "x", true, &mut out2);
        assert_eq!(out2.len(), 2);
    }
}
