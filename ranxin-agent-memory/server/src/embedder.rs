use crate::{config::Config, error::AppError};
use fastembed::{
    InitOptionsUserDefined, Pooling, TextEmbedding, TokenizerFiles, UserDefinedEmbeddingModel,
};
use std::{
    future::Future,
    pin::Pin,
    sync::{Arc, Mutex},
};
use tokio::sync::Semaphore;

fn find_original_model(
    root: &std::path::Path,
    depth: usize,
) -> Result<std::path::PathBuf, AppError> {
    const FILES: [&str; 5] = [
        "model_optimized.onnx",
        "tokenizer.json",
        "config.json",
        "special_tokens_map.json",
        "tokenizer_config.json",
    ];
    if FILES.iter().all(|name| root.join(name).is_file())
        && (root
            .file_name()
            .is_some_and(|n| n.to_string_lossy().contains("bge-small-zh-v1.5"))
            || depth == 0)
    {
        return Ok(root.to_owned());
    }
    if depth < 5 {
        if let Ok(entries) = std::fs::read_dir(root) {
            for entry in entries.flatten() {
                if entry.file_type().is_ok_and(|t| t.is_dir()) {
                    if let Ok(found) = find_original_model(&entry.path(), depth + 1) {
                        return Ok(found);
                    }
                }
            }
        }
    }
    Err(AppError::unavailable("Original bge-small-zh-v1.5 model_optimized.onnx cache is required in EMBEDDER_MODEL_DIR; refusing to change historical vector space"))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn discovers_only_original_complete_cache_without_deleting_it() {
        let root =
            std::env::temp_dir().join(format!("ranxin-model-cache-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        assert!(find_original_model(&root, 0).is_err());
        let model = root.join("fast-bge-small-zh-v1.5");
        std::fs::create_dir_all(&model).unwrap();
        for name in [
            "tokenizer.json",
            "config.json",
            "special_tokens_map.json",
            "tokenizer_config.json",
        ] {
            std::fs::write(model.join(name), "{}").unwrap();
        }
        std::fs::write(model.join("model.onnx"), "not the original").unwrap();
        assert!(find_original_model(&root, 0).is_err());
        std::fs::write(model.join("model_optimized.onnx"), "synthetic model").unwrap();
        assert_eq!(find_original_model(&root, 0).unwrap(), model);
        assert!(model.join("model.onnx").exists());
        std::fs::remove_dir_all(root).unwrap();
    }
}

pub trait Embedder: Send + Sync {
    fn embed(
        &self,
        texts: Vec<String>,
    ) -> Pin<Box<dyn Future<Output = Result<Vec<Vec<f32>>, AppError>> + Send + '_>>;
}
pub struct LocalEmbedder {
    model: Arc<Mutex<TextEmbedding>>,
    permits: Arc<Semaphore>,
}
impl LocalEmbedder {
    pub async fn load(config: &Config) -> Result<Self, AppError> {
        let root = config.model_dir.clone();
        let dir = tokio::task::spawn_blocking(move || find_original_model(&root, 0))
            .await
            .map_err(|_| AppError::unavailable("Cannot inspect model cache"))??;
        let model = tokio::task::spawn_blocking(move || {
            let read = |name: &str| {
                std::fs::read(dir.join(name))
                    .map_err(|_| AppError::unavailable("Cannot read model artifact"))
            };
            let files = TokenizerFiles {
                tokenizer_file: read("tokenizer.json")?,
                config_file: read("config.json")?,
                special_tokens_map_file: read("special_tokens_map.json")?,
                tokenizer_config_file: read("tokenizer_config.json")?,
            };
            let model = UserDefinedEmbeddingModel::new(read("model_optimized.onnx")?, files)
                .with_pooling(Pooling::Cls);
            let mut embedding = TextEmbedding::try_new_from_user_defined(
                model,
                InitOptionsUserDefined::new()
                    .with_max_length(512)
                    .with_intra_threads(2),
            )
            .map_err(|_| AppError::unavailable("Cannot initialize ONNX embedding model"))?;
            let probe = embedding
                .embed(["向量服务就绪检查"], Some(1))
                .map_err(|_| AppError::unavailable("Embedding readiness inference failed"))?;
            if probe.len() != 1 || probe[0].len() != 512 || probe[0].iter().any(|v| !v.is_finite())
            {
                return Err(AppError::unavailable("Unexpected embedding model output"));
            }
            Ok::<_, AppError>(embedding)
        })
        .await
        .map_err(|_| AppError::unavailable("Embedding initialization failed"))??;
        Ok(Self {
            model: Arc::new(Mutex::new(model)),
            permits: Arc::new(Semaphore::new(1)),
        })
    }
}
impl Embedder for LocalEmbedder {
    fn embed(
        &self,
        texts: Vec<String>,
    ) -> Pin<Box<dyn Future<Output = Result<Vec<Vec<f32>>, AppError>> + Send + '_>> {
        Box::pin(async move {
            if texts.is_empty() {
                return Ok(vec![]);
            }
            let permit = self
                .permits
                .clone()
                .try_acquire_owned()
                .map_err(|_| AppError::unavailable("Embedding worker is busy"))?;
            let model = self.model.clone();
            tokio::task::spawn_blocking(move || {
                let _permit = permit;
                let result = model
                    .lock()
                    .map_err(|_| AppError::unavailable("Embedding worker failed"))?
                    .embed(texts, Some(32))
                    .map_err(|_| AppError::unavailable("Embedding inference failed"))?;
                if result
                    .iter()
                    .any(|v| v.len() != 512 || v.iter().any(|f| !f.is_finite()))
                {
                    return Err(AppError::unavailable("Invalid model output"));
                }
                Ok(result)
            })
            .await
            .map_err(|_| AppError::unavailable("Embedding worker failed"))?
        })
    }
}
