use crate::error::AppError;
use sqlx::PgPool;
use uuid::Uuid;
use super::model::*;

pub async fn list_scenes(pool: &PgPool) -> Result<Vec<Scene>, AppError> {
    let scenes = sqlx::query_as::<_, Scene>("SELECT * FROM scenes ORDER BY updated_at DESC")
        .fetch_all(pool)
        .await?;
    Ok(scenes)
}

pub async fn create_scene(pool: &PgPool, req: CreateSceneReq) -> Result<Scene, AppError> {
    let prompt_template = req.prompt_template.unwrap_or_default();
    let scene = sqlx::query_as::<_, Scene>(
        "INSERT INTO scenes (name, description, prompt_template) VALUES ($1, $2, $3) RETURNING *"
    )
    .bind(req.name)
    .bind(req.description)
    .bind(prompt_template)
    .fetch_one(pool)
    .await?;
    Ok(scene)
}

pub async fn get_scene(pool: &PgPool, id: Uuid) -> Result<Scene, AppError> {
    let scene = sqlx::query_as::<_, Scene>("SELECT * FROM scenes WHERE id = $1")
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or_else(|| AppError::NotFound("Scene not found".to_string()))?;
    Ok(scene)
}

pub async fn update_scene(pool: &PgPool, id: Uuid, req: UpdateSceneReq) -> Result<Scene, AppError> {
    let scene = get_scene(pool, id).await?;
    let name = req.name.unwrap_or(scene.name);
    let description = req.description.or(scene.description);
    let prompt_template = req.prompt_template.unwrap_or(scene.prompt_template);

    let updated = sqlx::query_as::<_, Scene>(
        "UPDATE scenes SET name = $1, description = $2, prompt_template = $3, updated_at = NOW() WHERE id = $4 RETURNING *"
    )
    .bind(name)
    .bind(description)
    .bind(prompt_template)
    .bind(id)
    .fetch_one(pool)
    .await?;
    Ok(updated)
}

pub async fn delete_scene(pool: &PgPool, id: Uuid) -> Result<(), AppError> {
    sqlx::query("DELETE FROM scenes WHERE id = $1")
        .bind(id)
        .execute(pool)
        .await?;
    Ok(())
}

pub async fn clone_scene(pool: &PgPool, id: Uuid) -> Result<Scene, AppError> {
    let scene = get_scene(pool, id).await?;
    let new_name = format!("{} (Clone)", scene.name);
    let new_scene = sqlx::query_as::<_, Scene>(
        "INSERT INTO scenes (name, description, prompt_template) VALUES ($1, $2, $3) RETURNING *"
    )
    .bind(new_name)
    .bind(scene.description)
    .bind(scene.prompt_template)
    .fetch_one(pool)
    .await?;
    Ok(new_scene)
}

pub async fn register_image(pool: &PgPool, scene_id: Uuid, result_id: Option<Uuid>, req: RegisterImageReq) -> Result<SceneImage, AppError> {
    let img = sqlx::query_as::<_, SceneImage>(
        "INSERT INTO scene_images (scene_id, result_id, cos_key, cos_url, filename, caption) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *"
    )
    .bind(scene_id)
    .bind(result_id)
    .bind(req.cos_key)
    .bind(req.cos_url)
    .bind(req.filename)
    .bind(req.caption)
    .fetch_one(pool)
    .await?;
    Ok(img)
}

pub async fn delete_image(pool: &PgPool, img_id: Uuid) -> Result<(), AppError> {
    sqlx::query("DELETE FROM scene_images WHERE id = $1")
        .bind(img_id)
        .execute(pool)
        .await?;
    Ok(())
}

pub async fn list_images(pool: &PgPool, scene_id: Uuid) -> Result<Vec<SceneImage>, AppError> {
    let images = sqlx::query_as::<_, SceneImage>("SELECT * FROM scene_images WHERE scene_id = $1 ORDER BY created_at DESC")
        .bind(scene_id)
        .fetch_all(pool)
        .await?;
    Ok(images)
}

pub async fn create_result(pool: &PgPool, scene_id: Uuid, req: CreateResultReq) -> Result<SceneResult, AppError> {
    let mut meta = req.result_meta.unwrap_or(serde_json::Value::Object(serde_json::Map::new()));
    if let Some(obj) = meta.as_object_mut() {
        obj.insert("prompt".to_string(), serde_json::Value::String(req.prompt));
    }
    let res = sqlx::query_as::<_, SceneResult>(
        "INSERT INTO scene_results (scene_id, name, notes, result_meta) VALUES ($1, $2, $3, $4) RETURNING *"
    )
    .bind(scene_id)
    .bind(req.name)
    .bind(req.notes)
    .bind(meta)
    .fetch_one(pool)
    .await?;
    Ok(res)
}

pub async fn list_results(pool: &PgPool, scene_id: Uuid) -> Result<Vec<SceneResult>, AppError> {
    let results = sqlx::query_as::<_, SceneResult>("SELECT * FROM scene_results WHERE scene_id = $1 ORDER BY created_at DESC")
        .bind(scene_id)
        .fetch_all(pool)
        .await?;
    Ok(results)
}

pub async fn get_result(pool: &PgPool, result_id: Uuid) -> Result<SceneResult, AppError> {
    let result = sqlx::query_as::<_, SceneResult>("SELECT * FROM scene_results WHERE id = $1")
        .bind(result_id)
        .fetch_optional(pool)
        .await?
        .ok_or_else(|| AppError::NotFound("Result not found".to_string()))?;
    Ok(result)
}

pub async fn delete_result(pool: &PgPool, result_id: Uuid) -> Result<(), AppError> {
    sqlx::query("DELETE FROM scene_results WHERE id = $1")
        .bind(result_id)
        .execute(pool)
        .await?;
    Ok(())
}
