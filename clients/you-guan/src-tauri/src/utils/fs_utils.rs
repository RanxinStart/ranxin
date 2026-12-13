use std::fs;
use std::io::Read;
use std::path::PathBuf;

use base64::Engine;
use fs_extra::dir::CopyOptions;
use image::open as image_open;
use tokio::process::Command;
use walkdir::WalkDir;
use webp::Encoder;

use tauri::{AppHandle, Manager};
use tauri_plugin_fs::FsExt;
use tauri_plugin_opener::OpenerExt;

#[tauri::command]
pub async fn fs_add_permission(app: AppHandle, path: String) -> Result<(), String> {
    let path_buf = PathBuf::from(&path);

    // 规范化路径
    let normalized_path = match path_buf.canonicalize() {
        Ok(canonical) => canonical,
        Err(_) => return Err("路径无效或不存在".to_string()),
    };
    // 添加权限
    let scope = app.fs_scope();
    let result = match normalized_path.is_file() {
        true => scope.allow_file(&normalized_path),
        false => scope.allow_directory(&normalized_path, true),
    };
    result.map_err(|e| format!("添加权限失败: {}", e))?;

    // println!("已授权目录: {}", normalized_path.display());
    Ok(())
}

#[tauri::command]
pub async fn fs_image_to_base64(app: AppHandle, path: String) -> Result<String, String> {
    // 验证路径是否为图片文件
    let path_buf = PathBuf::from(&path);
    let extension = match path_buf.extension() {
        Some(ext) => ext.to_str().unwrap_or("").to_lowercase(),
        None => return Err("文件没有扩展名".to_string()),
    };

    // 检查是否为常见图片格式
    let image_extensions = ["jpg", "jpeg", "png", "gif", "bmp", "webp", "svg"];
    if !image_extensions.contains(&extension.as_str()) {
        return Err("文件不是常见的图片格式".to_string());
    }

    // 添加文件权限
    fs_add_permission(app.clone(), path).await?;

    // 读取文件内容
    let mut file = fs::File::open(&path_buf).map_err(|e| format!("打开文件失败: {}", e))?;
    let mut buffer = Vec::new();
    file.read_to_end(&mut buffer)
        .map_err(|e| format!("读取文件失败: {}", e))?;

    // 猜测MIME类型
    let mime_type = mime_guess::from_path(&path_buf)
        .first_or_octet_stream()
        .to_string();

    // 转换为base64
    let base64_encoded = base64::engine::general_purpose::STANDARD.encode(&buffer);

    // 构建data URL
    let data_url = format!("data:{mime_type};base64,{base64_encoded}");

    Ok(data_url)
}

#[tauri::command]
pub async fn fs_copy_dir(_app: AppHandle, src: String, dest: String) -> Result<(), String> {
    let src_path = PathBuf::from(src);
    let dest_path = PathBuf::from(dest);
    let options = CopyOptions::new();
    fs_extra::dir::copy(&src_path, &dest_path, &options)
        .map_err(|e| format!("复制目录失败: {}", e))?;

    Ok(())
}

// 启动应用程序 -异步版本，等待进程关闭后返回#[tauri::command]
#[tauri::command]
/// 启动程序并等待退出。
///
/// `pid_file` 可选：把刚启动的子进程 PID 写进该文件。网络拦截靠它把
/// 「这一局的记录」绑定到本局进程——按 exe 路径找在同路径双开时会绑错。
/// 写文件发生在启动瞬间，早于游戏发出第一个连接。
pub async fn fs_start_program(
    app: AppHandle,
    path: String,
    args: Vec<String>,
    pid_file: Option<String>,
) -> Result<(), String> {
    let path_buf = PathBuf::from(&path);

    // 1. 权限处理
    fs_add_permission(app.clone(), path).await?;

    // 2. 获取目录
    let exe_dir = path_buf
        .parent()
        .ok_or_else(|| "无法获取exe目录".to_string())?;

    // 3. 启动进程
    let mut child = Command::new(&path_buf)
        .current_dir(exe_dir)
        .args(args)
        .spawn()
        .map_err(|e| format!("启动失败: {}", e))?;

    // 先落 PID 再等待：辅助进程按这个值绑定，不再按路径猜。
    // 写失败不阻断启动——拦截会退化成按路径匹配，而不是游戏起不来。
    if let Some(f) = pid_file.as_ref() {
        match child.id() {
            Some(id) => {
                if let Err(e) = std::fs::write(f, id.to_string()) {
                    eprintln!("[Net] 写 PID 文件失败（将回退按路径匹配）: {e}");
                }
            }
            // 已经退出就拿不到 id：不写空文件，让辅助进程走超时/按路径的既有分支
            None => eprintln!("[Net] 进程已退出，未写 PID 文件"),
        }
    }

    // 4. 等待关闭
    let status = child.wait().await.map_err(|e| format!("等待失败: {}", e))?;

    // 5. 检查退出码
    match status.code() {
        Some(0) | None => Ok(()),
        Some(code) => Err(format!("异常退出码: {}", code)),
    }
}

// 使用文件管理器打开目录
#[tauri::command]
pub async fn open_path(app: AppHandle, path: String) -> Result<(), String> {
    let path_buf = PathBuf::from(&path);

    if !path_buf.exists() {
        return Err("路径不存在".to_string());
    }

    let target_path = if path_buf.is_file() {
        path_buf
            .parent()
            .ok_or("无法获取文件所在目录")?
            .to_path_buf()
    } else if path_buf.is_dir() {
        path_buf
    } else {
        return Err("无效的路径类型".to_string());
    };

    let target_path = target_path
        .canonicalize()
        .map_err(|e| format!("路径无效: {}", e))?;

    app.opener()
        .open_path(target_path.to_string_lossy().as_ref(), None::<&str>)
        .map_err(|e| format!("打开失败: {}", e))?;
    Ok(())
}

// 递归查找目录下的所有.exe文件 ，最多递归3层
#[tauri::command]
pub async fn seek_game_exe_list(path: String) -> Result<Vec<String>, String> {
    let max_depth = 3;
    let filter_starts_with_list = ["unins", "UnityCrashHandler", "notification_helper"];

    // 验证路径是否存在
    let path_buf = PathBuf::from(&path);
    if !path_buf.exists() {
        return Err("路径不存在".to_string());
    }

    // 递归寻找exe
    let result_list: Vec<String> = WalkDir::new(&path_buf)
        .max_depth(max_depth)
        .into_iter()
        .filter_map(|e| e.ok()) // 过滤错误项
        .filter(|e| e.path().is_file()) // 过滤结果为文件
        //过滤出.exe文件项
        .filter(|e| {
            e.path()
                .extension()
                .map(|ext| ext.eq_ignore_ascii_case("exe"))
                .unwrap_or(false)
        })
        // 过滤掉以指定字符串开头的文件项
        .filter(|e| {
            let file_name = e.path().file_name().unwrap().to_string_lossy();
            !filter_starts_with_list
                .iter()
                .any(|str| file_name.starts_with(str))
        })
        .map(|e| e.path().to_string_lossy().into_owned())
        .collect::<Vec<String>>();

    Ok(result_list)
}

// 删除目录和对应的文件
#[tauri::command]
pub async fn fs_remove_dir(_app: AppHandle, path: String) -> Result<(), String> {
    let path_buf = PathBuf::from(&path);
    if !path_buf.exists() {
        return Err("路径不存在".to_string());
    }
    if path_buf.is_relative() {
        return Err("只能删除绝对路径目录".to_string());
    }
    fs::remove_dir_all(&path_buf).map_err(|e| format!("删除目录失败: {}", e))?;
    Ok(())
}

// 清空目录内的所有内容（保留目录本身）
// 用于「删除游戏文件」：只清空 Game/ 内的游戏本体，保留 Assets/ 封面与 origin.json
#[tauri::command]
pub async fn fs_clear_dir(_app: AppHandle, path: String) -> Result<(), String> {
    let path_buf = PathBuf::from(&path);
    if !path_buf.exists() {
        return Err("路径不存在".to_string());
    }
    if path_buf.is_relative() {
        return Err("只能清空绝对路径目录".to_string());
    }
    if !path_buf.is_dir() {
        return Err("指定路径不是目录".to_string());
    }
    tokio::task::spawn_blocking(move || -> Result<(), String> {
        let entries = fs::read_dir(&path_buf).map_err(|e| format!("读取目录失败: {}", e))?;
        for entry in entries {
            let entry = entry.map_err(|e| format!("读取目录项失败: {}", e))?;
            let entry_path = entry.path();
            if entry_path.is_dir() {
                fs::remove_dir_all(&entry_path).map_err(|e| format!("删除目录失败: {}", e))?;
            } else {
                fs::remove_file(&entry_path).map_err(|e| format!("删除文件失败: {}", e))?;
            }
        }
        Ok(())
    })
    .await
    .map_err(|e| format!("清空目录任务失败: {}", e))?
}

// 删除对应的图片文件
#[tauri::command]
pub async fn fs_remove_file(_app: AppHandle, path: String) -> Result<(), String> {
    let path_buf = PathBuf::from(&path);
    if !path_buf.exists() {
        return Err("路径不存在".to_string());
    }
    if path_buf.is_relative() {
        return Err("只能删除绝对路径图片文件".to_string());
    }
    fs::remove_file(&path_buf).map_err(|e| format!("删除图片失败: {}", e))?;
    Ok(())
}

// 检测目录是否可写（通过创建临时文件并删除来判定）
// 用于标记模式（link）下注入 cirno-mod.js 前的权限预检
#[tauri::command]
pub async fn fs_check_writable(_app: AppHandle, path: String) -> Result<bool, String> {
    let path_buf = PathBuf::from(&path);
    if !path_buf.exists() {
        // 路径不存在时返回不可写，让前端走"提示并阻止"流程
        return Ok(false);
    }
    if !path_buf.is_dir() {
        return Err("指定路径不是目录".to_string());
    }
    let test_file = path_buf.join(".cirno_write_test");
    match fs::File::create(&test_file) {
        Ok(_) => {
            let _ = fs::remove_file(&test_file);
            Ok(true)
        }
        Err(_) => Ok(false),
    }
}

// 缓存图片快照
#[tauri::command]
pub async fn fs_get_image_snapshot(app: AppHandle, path: String) -> Result<Box<[u8]>, String> {
    const QUALITY: f32 = 1.0; // 压缩质量 0.0-1.0
    let cache_dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| format!("获取缓存目录失败: {}", e))?
        .join("image_snapshot");
    let path_buf = PathBuf::from(&path);
    if !path_buf.exists() {
        return Err("路径不存在".to_string());
    }
    // 图片大小作为唯一标识
    let file_size = fs::metadata(&path_buf)
        .map_err(|e| format!("获取文件大小失败: {}", e))?
        .len();
    // 缓存图片文件路径
    let cache_file_name = format!(
        "{}-s{}.quality{}.webp",
        path_buf.file_stem().unwrap().to_string_lossy(),
        file_size,
        QUALITY * 100.0
    );
    let cache_path = cache_dir.join(&cache_file_name);

    // 检查缓存文件是否存在
    if cache_path.exists() {
        // 读取缓存文件内容
        let mut file =
            fs::File::open(&cache_path).map_err(|e| format!("打开缓存文件失败: {}", e))?;
        let mut buffer = Vec::new();
        file.read_to_end(&mut buffer)
            .map_err(|e| format!("读取缓存文件失败: {}", e))?;
        return Ok(buffer.into_boxed_slice());
    }

    // 打开图片文件
    let image = image_open(&path_buf).map_err(|e| format!("打开图片失败: {}", e))?;
    let rgba_img = image.to_rgba8();

    if !cache_dir.exists() {
        fs::create_dir_all(&cache_dir).map_err(|e| format!("创建缓存目录失败: {}", e))?;
    }

    let encoder = Encoder::from_rgba(&rgba_img, rgba_img.width(), rgba_img.height());
    let webp_data = encoder.encode(QUALITY).to_vec();
    // 写入缓存图片文件
    fs::write(cache_path, &webp_data).map_err(|e| format!("写入缓存图片文件失败: {}", e))?;
    println!("已缓存图片:{}", cache_dir.to_str().unwrap_or(""));
    // 返回图片Uint8Array
    Ok(webp_data.into_boxed_slice())
}
