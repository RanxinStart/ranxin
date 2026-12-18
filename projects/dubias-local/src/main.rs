//! Offline CLI for the dubias-local skill.
//! Subcommands: verify-data, challenges, collect, analyze.
//! Analysis uses the vendored upstream Rust SDK (`lmfpd`) against local files only; no network calls.

use std::collections::BTreeMap;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process;
use std::time::{SystemTime, UNIX_EPOCH};

use lmfpd::{Decision, Detector, LoadOptions, Output, ProbabilityStatus};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

const HELP: &str = r#"dubias - Dubias 本地整数指纹相似度匹配工具（离线，无 Bun/Node 依赖）

用法:
  dubias verify-data [--data-dir <dir>]
  dubias challenges [--out <challenges.json>] [--count 1..3]
  dubias collect --challenges <challenges.json> --samples-dir <dir> --out <answers.json>
  dubias analyze --input <answers.json> [--out <result.json>] [--top 10] [--json] [--no-write] [--data-dir <dir>]

数据目录默认会自动在 exe 上层查找 data/source.json。
verify-data 只做本地文件存在性与 SHA-256 校验，不访问网络。
"#;

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    let result = match args.first().map(String::as_str) {
        None | Some("-h") | Some("--help") | Some("help") => {
            print!("{HELP}");
            Ok(())
        }
        Some("verify-data") => verify_data(&args[1..]),
        Some("challenges") => challenges(&args[1..]),
        Some("collect") => collect(&args[1..]),
        Some("analyze") => analyze(&args[1..]),
        Some(other) => Err(format!("未知子命令: {other}\n\n{HELP}")),
    };
    if let Err(error) = result {
        eprintln!("{error}");
        process::exit(1);
    }
}

fn option(args: &[String], name: &str) -> Option<String> {
    args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).cloned()
}

fn flag(args: &[String], name: &str) -> bool {
    args.iter().any(|a| a == name)
}

fn now_unix() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

fn exe_dir() -> PathBuf {
    env::current_exe()
        .ok()
        .and_then(|path| path.parent().map(Path::to_path_buf))
        .unwrap_or_else(|| env::current_dir().unwrap_or_else(|_| PathBuf::from(".")))
}

fn default_data_dir() -> PathBuf {
    let mut dir = exe_dir();
    for _ in 0..6 {
        let candidate = dir.join("data");
        if candidate.join("source.json").is_file() {
            return candidate;
        }
        match dir.parent() {
            Some(parent) => dir = parent.to_path_buf(),
            None => break,
        }
    }
    PathBuf::from("data")
}

fn data_dir(args: &[String]) -> PathBuf {
    option(args, "--data-dir")
        .map(|value| resolve(&value))
        .unwrap_or_else(default_data_dir)
}

fn resolve(value: &str) -> PathBuf {
    let path = Path::new(value);
    if path.is_absolute() {
        path.to_path_buf()
    } else {
        env::current_dir().unwrap_or_else(|_| PathBuf::from(".")).join(path)
    }
}

fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    hasher.finalize().iter().map(|byte| format!("{byte:02x}")).collect()
}

#[derive(Deserialize)]
struct SourceFile {
    bytes: u64,
    sha256: String,
}

#[derive(Deserialize)]
struct SourceManifest {
    commit: String,
    source: String,
    files: BTreeMap<String, SourceFile>,
}

fn verify_data(args: &[String]) -> Result<(), String> {
    let dir = data_dir(args);
    let manifest_path = dir.join("source.json");
    let manifest: SourceManifest = serde_json::from_slice(
        &fs::read(&manifest_path).map_err(|error| format!("读取 {} 失败: {error}", manifest_path.display()))?,
    )
    .map_err(|error| format!("解析 {} 失败: {error}", manifest_path.display()))?;

    println!("Dubias 本地参考库校验 · commit {}", &manifest.commit[..manifest.commit.len().min(10)]);
    println!("来源记录: {}", manifest.source);
    let mut failures = 0usize;

    for (name, entry) in &manifest.files {
        let path = dir.join(name);
        match fs::read(&path) {
            Ok(bytes) => {
                let actual = sha256_hex(&bytes);
                if bytes.len() as u64 != entry.bytes {
                    println!("[FAIL] {name}: 大小 {} bytes，期望 {} bytes", bytes.len(), entry.bytes);
                    failures += 1;
                } else if actual != entry.sha256 {
                    println!("[FAIL] {name}: SHA-256 不匹配（实际 {actual}）");
                    failures += 1;
                } else {
                    println!("[ok] {name}: {} bytes，SHA-256 正确", entry.bytes);
                }
            }
            Err(error) => {
                println!("[MISSING] {name}: {error}");
                failures += 1;
            }
        }
    }

    if failures > 0 {
        return Err(format!(
            "本地参考库校验失败（{failures} 项）。本工具不联网、不会自动下载，请检查 data 目录。"
        ));
    }
    println!("数据目录: {}（本地校验通过，未访问网络）", dir.display());
    Ok(())
}

fn challenges(args: &[String]) -> Result<(), String> {
    let count: usize = option(args, "--count").unwrap_or_else(|| "3".into()).parse().unwrap_or(0);
    if !(1..=3).contains(&count) {
        return Err("--count 必须是 1 到 3 的整数".into());
    }
    let list = lmfpd::generate_challenges(count).map_err(|error| format!("生成挑战失败: {error}"))?;
    let payload = json!({
        "generated_at_unix": now_unix(),
        "challenges": list,
    });
    let text = serde_json::to_string_pretty(&payload).map_err(|error| error.to_string())? + "\n";
    match option(args, "--out") {
        Some(out) => {
            let destination = resolve(&out);
            if let Some(parent) = destination.parent() {
                fs::create_dir_all(parent).map_err(|error| format!("创建目录失败: {error}"))?;
            }
            fs::write(&destination, &text).map_err(|error| format!("写入 {} 失败: {error}", destination.display()))?;
            println!("已生成 {} 道挑战: {}", list.len(), destination.display());
            for (index, challenge) in list.iter().enumerate() {
                println!("  #{} id={} expected_count={}", index + 1, challenge.id, challenge.expected_count);
            }
        }
        None => print!("{text}"),
    }
    Ok(())
}

fn collect(args: &[String]) -> Result<(), String> {
    let challenges_arg = option(args, "--challenges").ok_or("缺少 --challenges")?;
    let samples_dir_arg = option(args, "--samples-dir").ok_or("缺少 --samples-dir")?;
    let out_arg = option(args, "--out").ok_or("缺少 --out")?;

    let challenges_path = resolve(&challenges_arg);
    let samples_dir = resolve(&samples_dir_arg);
    let out_path = resolve(&out_arg);
    let parsed: Value = serde_json::from_slice(
        &fs::read(&challenges_path).map_err(|error| format!("读取 {} 失败: {error}", challenges_path.display()))?,
    )
    .map_err(|error| format!("解析 {} 失败: {error}", challenges_path.display()))?;
    let list = parsed.get("challenges").and_then(Value::as_array).ok_or("challenges.json 中没有 challenges 数组")?;
    if list.is_empty() {
        return Err("challenges.json 中没有挑战".into());
    }

    let mut samples = Vec::new();
    for (index, challenge) in list.iter().enumerate() {
        let file = samples_dir.join(format!("sample-{}.txt", index + 1));
        let text = fs::read_to_string(&file)
            .map_err(|error| format!("缺少或无法读取子代理回答文件 {}: {error}", file.display()))?;
        let text = text.trim().to_string();
        if text.is_empty() {
            return Err(format!("回答文件为空: {}", file.display()));
        }
        let id = challenge.get("id").and_then(Value::as_str).ok_or("挑战缺少 id")?;
        let expected = challenge.get("expected_count").and_then(Value::as_u64).ok_or("挑战缺少 expected_count")?;
        samples.push(json!({
            "challenge_id": id,
            "expected_count": expected,
            "text": text,
        }));
    }

    let payload = json!({
        "collected_at_unix": now_unix(),
        "samples": samples,
    });
    if let Some(parent) = out_path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("创建目录失败: {error}"))?;
    }
    let text = serde_json::to_string_pretty(&payload).map_err(|error| error.to_string())? + "\n";
    fs::write(&out_path, text).map_err(|error| format!("写入 {} 失败: {error}", out_path.display()))?;
    println!("已收集 {} 条回答: {}", samples.len(), out_path.display());
    Ok(())
}

struct SampleInput {
    challenge_id: Option<String>,
    expected_count: u64,
    text: String,
}

fn read_samples(input_path: &Path) -> Result<Vec<SampleInput>, String> {
    let raw: Value = serde_json::from_slice(
        &fs::read(input_path).map_err(|error| format!("无法读取输入 JSON {}: {error}", input_path.display()))?,
    )
    .map_err(|error| format!("解析输入 JSON 失败: {error}"))?;
    let array = if let Some(array) = raw.as_array() {
        array.clone()
    } else if let Some(array) = raw.get("samples").and_then(Value::as_array) {
        array.clone()
    } else {
        return Err("输入必须包含 1 到 3 条样本（数组，或 { \"samples\": [...] }）。".into());
    };
    if array.is_empty() || array.len() > 3 {
        return Err("输入必须包含 1 到 3 条样本（数组，或 { \"samples\": [...] }）。".into());
    }
    let mut samples = Vec::new();
    for (index, item) in array.iter().enumerate() {
        let text = item
            .get("text")
            .and_then(Value::as_str)
            .ok_or_else(|| format!("第 {} 条样本缺少字符串 text。", index + 1))?;
        let expected = item
            .get("expected_count")
            .and_then(Value::as_u64)
            .filter(|value| *value > 0)
            .ok_or_else(|| format!("第 {} 条样本的 expected_count 必须是正整数。", index + 1))?;
        samples.push(SampleInput {
            challenge_id: item.get("challenge_id").and_then(Value::as_str).map(str::to_string),
            expected_count: expected,
            text: text.to_string(),
        });
    }
    Ok(samples)
}

fn percent(value: Option<f64>) -> String {
    match value {
        Some(number) if number.is_finite() => format!("{:.2}%", number * 100.0),
        _ => "—".into(),
    }
}

fn analyze(args: &[String]) -> Result<(), String> {
    let input_arg = option(args, "--input").ok_or("用法: dubias analyze --input <answers.json> [--out <result.json>]")?;
    let input_path = resolve(&input_arg);
    let output_path = option(args, "--out")
        .map(|value| resolve(&value))
        .unwrap_or_else(|| input_path.parent().unwrap_or_else(|| Path::new(".")).join("result.json"));
    let data_dir = data_dir(args);
    let top_n = option(args, "--top").and_then(|value| value.parse::<usize>().ok()).unwrap_or(10).max(1);
    let json_only = flag(args, "--json");
    let no_write = flag(args, "--no-write");

    let samples = read_samples(&input_path)?;
    let outputs: Vec<Output> = samples
        .iter()
        .map(|sample| Output { text: sample.text.clone(), expected_count: sample.expected_count })
        .collect();

    let options = LoadOptions {
        sources: vec![data_dir.to_string_lossy().to_string()],
        cache: PathBuf::new(),
        ttl: 0.0,
    };
    let detector = Detector::load(&options).map_err(|error| {
        format!(
            "参考库文件缺失、损坏或不匹配（{}）。请先运行: dubias verify-data\n{error}",
            data_dir.display()
        )
    })?;
    let analysis = detector.analyze(&outputs, false).map_err(|error| format!("评分失败: {error}"))?;

    let source: Value = fs::read(data_dir.join("source.json"))
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or(Value::Null);
    let bank: Value = fs::read(data_dir.join("unified_bank.json"))
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or(Value::Null);
    let model_count = bank.get("models").and_then(Value::as_array).map(Vec::len).unwrap_or(0);

    let decision = match analysis.decision {
        Decision::Scored => "scored",
        Decision::Partial => "partial",
        Decision::Unscorable => "unscorable",
        Decision::NotModel => "not_model",
    };
    let probability_status = match analysis.probability_status {
        ProbabilityStatus::Unavailable => "unavailable",
        ProbabilityStatus::ReferenceCalibrated => "reference_calibrated",
    };

    let results: Vec<Value> = analysis
        .results
        .iter()
        .enumerate()
        .map(|(index, item)| {
            json!({
                "rank": index + 1,
                "model": item.model,
                "display_name": item.display_name,
                "family": item.family,
                "family_name": item.family_name,
                "probability": item.probability,
                "score": item.score,
            })
        })
        .collect();
    let diagnostics: Vec<Value> = analysis
        .diagnostics
        .iter()
        .enumerate()
        .map(|(index, item)| {
            let sample = &samples[index.min(samples.len().saturating_sub(1))];
            json!({
                "index": item.index,
                "challenge_id": sample.challenge_id,
                "expected_count": sample.expected_count,
                "parsed_numbers": item.parsed_numbers,
                "minimum_numbers": item.minimum_numbers,
                "accepted": item.accepted,
                "raw_out_of_range_count": item.raw_out_of_range_count,
            })
        })
        .collect();

    let payload = json!({
        "tool": "dubias-local-rust",
        "generated_at_unix": now_unix(),
        "data": {
            "source": source.get("source").cloned().unwrap_or(Value::Null),
            "commit": source.get("commit").cloned().unwrap_or(Value::Null),
            "bank_built_at": detector.built_at(),
            "model_count": model_count,
            "reference_sha256": bank.get("reference_sha256").cloned().unwrap_or(Value::Null),
        },
        "input": input_path.to_string_lossy(),
        "summary": {
            "decision": decision,
            "prediction": analysis.prediction,
            "prediction_name": analysis.prediction_name,
            "family_prediction": analysis.family_prediction,
            "family_prediction_name": analysis.family_prediction_name,
            "probability": analysis.probability,
            "probability_status": probability_status,
            "probability_scope": analysis.probability_scope,
            "used_outputs": analysis.used_outputs,
            "ranking_score": analysis.ranking_score,
            "evidence": analysis.evidence,
            "sequence": analysis.sequence,
        },
        "diagnostics": diagnostics,
        "results": results,
    });

    if !no_write {
        if let Some(parent) = output_path.parent() {
            fs::create_dir_all(parent).map_err(|error| format!("创建目录失败: {error}"))?;
        }
        let text = serde_json::to_string_pretty(&payload).map_err(|error| error.to_string())? + "\n";
        fs::write(&output_path, text).map_err(|error| format!("写入 {} 失败: {error}", output_path.display()))?;
    }

    if json_only {
        println!("{}", serde_json::to_string_pretty(&payload).map_err(|error| error.to_string())?);
        return Ok(());
    }

    let decision_label = match decision {
        "scored" => "已校准相似度排名",
        "partial" => "部分样本相似度排名",
        "not_model" => "序列形态与参考库差异较大",
        _ => "有效样本不足",
    };
    println!("Dubias 本地相似度匹配结果 (Rust)");
    println!(
        "参考库: {} | {} 个模型 | commit {}",
        detector.built_at(),
        model_count,
        source.get("commit").and_then(Value::as_str).unwrap_or("?").chars().take(10).collect::<String>()
    );
    println!("有效样本: {}/3 | 结果: {}", analysis.used_outputs, decision_label);
    for item in &diagnostics {
        let index = item["index"].as_u64().unwrap_or(0) + 1;
        let id = item["challenge_id"].as_str().map(|value| format!(" ({value})")).unwrap_or_default();
        println!(
            "  样本 {}{}: 解析 {} 个 / 要求 {} 个，最低 {} 个 -> {}",
            index,
            id,
            item["parsed_numbers"],
            item["expected_count"],
            item["minimum_numbers"],
            if item["accepted"].as_bool().unwrap_or(false) { "有效" } else { "无效" }
        );
    }
    if let Some(sequence) = &analysis.sequence {
        println!(
            "序列形态检查: model_like={} | 自相关={:.3} | 小步比例={:.2}%",
            sequence.model_like,
            sequence.autocorrelation,
            sequence.small_step_share * 100.0
        );
    }
    println!("提示: {} — {}", analysis.evidence.label, analysis.evidence.reason);

    if analysis.results.is_empty() {
        println!("\n没有生成候选列表。");
        return Ok(());
    }

    let top = analysis.results.len().min(top_n);
    println!("\n相似度候选列表（前 {} / 共 {} 个）", top, analysis.results.len());
    println!("排名  模型                              相对概率    家族");
    println!("----  --------------------------------  ----------  --------------------");
    for (index, item) in analysis.results.iter().take(top).enumerate() {
        println!(
            "{:>4}  {:<32}  {:>9}  {}",
            index + 1,
            item.model,
            percent(item.probability),
            item.family_name
        );
    }
    if !no_write {
        println!("\n完整结果已写入: {}", output_path.display());
    }
    Ok(())
}
