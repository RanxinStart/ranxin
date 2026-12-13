// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
use image::{ImageReader, ImageFormat};
use std::io::Cursor;
use std::io::Write;
use zip::write::FileOptions;
use zip::ZipWriter;
use base64::Engine;
use base64::engine::general_purpose;

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[tauri::command]
async fn resize_image(image: Vec<u8>, width: u32, height: u32) -> String {
    // 在异步线程中处理图片，避免阻塞主线程
    tauri::async_runtime::spawn_blocking(move || {
        // 读取图片
        let cursor = Cursor::new(image);
        let reader = ImageReader::new(cursor).with_guessed_format().unwrap();
        let img = reader.decode().unwrap();

        // 调整尺寸 - 使用 resize_exact 强制按照指定宽高调整，不保持原始比例
        let resized = img.resize_exact(width, height, image::imageops::FilterType::Lanczos3);

        // 编码为 PNG
        let mut bytes: Vec<u8> = Vec::new();
        resized.write_to(&mut Cursor::new(&mut bytes), ImageFormat::Png).unwrap();

        // 转换为 base64
        general_purpose::STANDARD.encode(bytes)
    }).await.unwrap()
}

#[tauri::command]
async fn save_to_zip(images: Vec<serde_json::Value>) -> Result<(), String> {
    use std::fs::File;
    use std::path::PathBuf;

    // 暂时使用固定路径
    let path = PathBuf::from("resized_images.zip");

    // 检查目录是否存在，如果不存在则创建
    if let Some(parent) = path.parent() {
        if !parent.exists() {
            std::fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {:?}", e))?;
        }
    }

    // 创建 ZIP 文件
    let file = File::create(path).map_err(|e| format!("创建文件失败: {:?}", e))?;
    let mut zip = ZipWriter::new(file);

    // 添加图片到 ZIP
    for image in images {
        let name = image["name"].as_str().ok_or("获取文件名失败")?;
        let data_url = image["data_url"].as_str().ok_or("获取图片数据失败")?;

        let options = FileOptions::default();
        zip.start_file(name, options).map_err(|e| format!("添加文件到 ZIP 失败: {:?}", e))?;

        // 从 base64 解码图片数据
        let base64_data = data_url.split(",").nth(1).ok_or("解析 base64 数据失败")?;
        let data = general_purpose::STANDARD.decode(base64_data).map_err(|e| format!("解码 base64 数据失败: {:?}", e))?;
        zip.write_all(&data).map_err(|e| format!("写入文件到 ZIP 失败: {:?}", e))?;
    }

    zip.finish().map_err(|e| format!("完成 ZIP 压缩失败: {:?}", e))?;

    Ok(())
}



#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![greet, resize_image, save_to_zip])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
