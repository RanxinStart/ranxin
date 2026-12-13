use crate::error::AppError;
use crate::modules::prompt_tag::service::fetch_tags_map;
use sqlx::PgPool;
use std::collections::HashMap;
use uuid::Uuid;
use super::model::*;

/// 场景分类枚举：与前端 Tabs 及 migration 约束保持一致
const PROMPT_CATEGORIES: [&str; 4] = ["text2image", "image2image", "video", "gif"];

fn validate_category(category: &str) -> Result<(), AppError> {
    if PROMPT_CATEGORIES.contains(&category) {
        Ok(())
    } else {
        Err(AppError::BadRequest(format!("不支持的场景分类: {}", category)))
    }
}

async fn fetch_images_map(
    pool: &PgPool,
    item_ids: &[Uuid],
) -> Result<HashMap<Uuid, Vec<PromptItemImage>>, AppError> {
    let mut map: HashMap<Uuid, Vec<PromptItemImage>> = HashMap::new();
    if item_ids.is_empty() {
        return Ok(map);
    }
    let images = sqlx::query_as::<_, PromptItemImage>(
        "SELECT * FROM prompt_item_images WHERE prompt_item_id = ANY($1)
         ORDER BY sort_order ASC, created_at DESC",
    )
    .bind(item_ids)
    .fetch_all(pool)
    .await?;

    let image_ids: Vec<Uuid> = images.iter().map(|img| img.id).collect();
    let mut tags_map = fetch_tags_map(pool, &image_ids).await?;
    for mut img in images {
        img.tags = tags_map.remove(&img.id).unwrap_or_default();
        map.entry(img.prompt_item_id).or_default().push(img);
    }
    Ok(map)
}

pub async fn list_top_level_items(pool: &PgPool) -> Result<Vec<PromptItemListItem>, AppError> {
    let items = sqlx::query_as::<_, PromptItemListItem>(
        "SELECT pi.*, COALESCE(c.count, 0) AS result_count
         FROM prompt_items pi
         LEFT JOIN (
             SELECT parent_id, COUNT(*) AS count
             FROM prompt_items
             WHERE parent_id IS NOT NULL
             GROUP BY parent_id
         ) c ON c.parent_id = pi.id
         WHERE pi.parent_id IS NULL
         ORDER BY pi.updated_at DESC"
    )
    .fetch_all(pool)
    .await?;
    Ok(items)
}

/// 平铺所有场景的子结果（含所属场景名称与分类），供主界面分类 Tabs 使用
pub async fn list_results(pool: &PgPool) -> Result<Vec<PromptResultListItem>, AppError> {
    let rows = sqlx::query_as::<_, PromptResultRow>(
        "SELECT c.*, p.name AS parent_name, p.category AS parent_category
         FROM prompt_items c
         JOIN prompt_items p ON c.parent_id = p.id
         ORDER BY c.created_at DESC"
    )
    .fetch_all(pool)
    .await?;

    let ids: Vec<Uuid> = rows.iter().map(|r| r.item.id).collect();
    let mut images_map = fetch_images_map(pool, &ids).await?;

    Ok(rows
        .into_iter()
        .map(|row| PromptResultListItem {
            images: images_map.remove(&row.item.id).unwrap_or_default(),
            item: row.item,
            parent_name: row.parent_name,
            parent_category: row.parent_category,
        })
        .collect())
}

pub async fn get_prompt_item(pool: &PgPool, id: Uuid) -> Result<PromptItem, AppError> {
    let item = sqlx::query_as::<_, PromptItem>("SELECT * FROM prompt_items WHERE id = $1")
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or_else(|| AppError::NotFound("PromptItem not found".to_string()))?;
    Ok(item)
}

pub async fn get_prompt_item_detail(pool: &PgPool, id: Uuid) -> Result<PromptItemDetail, AppError> {
    let item = get_prompt_item(pool, id).await?;

    let mut images_map = fetch_images_map(pool, &[id]).await?;
    let images = images_map.remove(&id).unwrap_or_default();

    let children = sqlx::query_as::<_, PromptItem>(
        "SELECT * FROM prompt_items WHERE parent_id = $1 ORDER BY created_at DESC"
    )
    .bind(id)
    .fetch_all(pool)
    .await?;

    let child_ids: Vec<Uuid> = children.iter().map(|c| c.id).collect();
    let mut child_images_map = fetch_images_map(pool, &child_ids).await?;

    let children_with_images: Vec<PromptItemWithImages> = children
        .into_iter()
        .map(|child| {
            let child_images = child_images_map.remove(&child.id).unwrap_or_default();
            PromptItemWithImages { item: child, images: child_images }
        })
        .collect();

    Ok(PromptItemDetail {
        item,
        images,
        children: children_with_images,
    })
}

pub async fn create_prompt_item(pool: &PgPool, req: CreatePromptItemReq) -> Result<PromptItem, AppError> {
    let category = req.category.unwrap_or_else(|| "text2image".to_string());
    validate_category(&category)?;

    let item = sqlx::query_as::<_, PromptItem>(
        "INSERT INTO prompt_items (name, description, current_prompt, pre_prompt, category)
         VALUES ($1, $2, $3, $4, $5) RETURNING *"
    )
    .bind(req.name)
    .bind(req.description)
    .bind(req.current_prompt)
    .bind(req.pre_prompt.filter(|p| !p.trim().is_empty()))
    .bind(category)
    .fetch_one(pool)
    .await?;
    Ok(item)
}

pub async fn create_result(pool: &PgPool, parent_id: Uuid, req: CreateResultReq) -> Result<PromptItem, AppError> {
    // 校验父存在
    get_prompt_item(pool, parent_id).await?;

    let now = chrono::Utc::now();
    let name = format!("结果 - {}", now.format("%Y-%m-%d %H:%M:%S"));
    let current_prompt = req.current_prompt.unwrap_or_default();

    let mut tx = pool.begin().await?;

    let item = sqlx::query_as::<_, PromptItem>(
        "INSERT INTO prompt_items (name, current_prompt, notes, parent_id, category)
         SELECT $1, $2, $3, $4, category FROM prompt_items WHERE id = $4
         RETURNING *"
    )
    .bind(name)
    .bind(&current_prompt)
    .bind(req.notes)
    .bind(parent_id)
    .fetch_one(&mut *tx)
    .await?;

    if let Some(images) = req.images {
        for img in images {
            let sort_order = img.sort_order.unwrap_or(0);
            sqlx::query(
                "INSERT INTO prompt_item_images (prompt_item_id, cos_key, cos_url, filename, image_type, sort_order, content_hash)
                 VALUES ($1, $2, $3, $4, $5, $6, $7)"
            )
            .bind(item.id)
            .bind(img.cos_key)
            .bind(img.cos_url)
            .bind(img.filename)
            .bind(img.image_type)
            .bind(sort_order)
            .bind(img.content_hash)
            .execute(&mut *tx)
            .await?;
        }
    }

    tx.commit().await?;
    Ok(item)
}

pub async fn update_prompt_item(pool: &PgPool, id: Uuid, req: UpdatePromptItemReq) -> Result<PromptItem, AppError> {
    get_prompt_item(pool, id).await?;

    if let Some(category) = req.category.as_deref() {
        validate_category(category)?;
    }

    // COALESCE 模式：只更新非 None 字段，None 时保留原值
    // pre_prompt 额外区分空字符串：传 "" 表示清空，传 NULL 表示不修改
    let item = sqlx::query_as::<_, PromptItem>(
        "UPDATE prompt_items
         SET name            = COALESCE($1, name),
             description     = COALESCE($2, description),
             current_prompt  = COALESCE($3, current_prompt),
             pre_prompt      = CASE
                 WHEN $4::text IS NULL THEN pre_prompt
                 WHEN btrim($4) = '' THEN NULL
                 ELSE $4
             END,
             notes           = COALESCE($5, notes),
             effect_rating   = COALESCE($6, effect_rating),
             category        = COALESCE($7, category),
             updated_at      = NOW()
         WHERE id = $8 RETURNING *"
    )
    .bind(req.name)
    .bind(req.description)
    .bind(req.current_prompt)
    .bind(req.pre_prompt)
    .bind(req.notes)
    .bind(req.effect_rating)
    .bind(req.category)
    .bind(id)
    .fetch_one(pool)
    .await?;
    Ok(item)
}

pub async fn update_current_prompt(pool: &PgPool, id: Uuid, req: UpdateCurrentPromptReq) -> Result<PromptItem, AppError> {
    get_prompt_item(pool, id).await?;

    let item = sqlx::query_as::<_, PromptItem>(
        "UPDATE prompt_items SET current_prompt = $1, updated_at = NOW() WHERE id = $2 RETURNING *"
    )
    .bind(req.current_prompt)
    .bind(id)
    .fetch_one(pool)
    .await?;
    Ok(item)
}

pub async fn delete_prompt_item(pool: &PgPool, id: Uuid) -> Result<(), AppError> {
    sqlx::query("DELETE FROM prompt_items WHERE id = $1")
        .bind(id)
        .execute(pool)
        .await?;
    Ok(())
}

pub async fn fork_prompt_item(pool: &PgPool, id: Uuid, req: ForkReq) -> Result<PromptItem, AppError> {
    let source = get_prompt_item(pool, id).await?;

    let new_name = req.name.unwrap_or_else(|| format!("{} (fork)", source.name));
    let new_prompt = req.current_prompt.unwrap_or_else(|| source.current_prompt);

    let item = create_prompt_item(pool, CreatePromptItemReq {
        name: new_name,
        description: source.description,
        current_prompt: new_prompt,
        pre_prompt: source.pre_prompt,
        category: Some(source.category),
    }).await?;

    Ok(item)
}

pub async fn add_images(pool: &PgPool, item_id: Uuid, images: Vec<CreateImageReq>) -> Result<Vec<PromptItemImage>, AppError> {
    // 校验父存在
    get_prompt_item(pool, item_id).await?;

    let mut tx = pool.begin().await?;
    let mut inserted: Vec<PromptItemImage> = Vec::with_capacity(images.len());

    for img in images {
        let sort_order = img.sort_order.unwrap_or(0);
        let row = sqlx::query_as::<_, PromptItemImage>(
            "INSERT INTO prompt_item_images (prompt_item_id, cos_key, cos_url, filename, image_type, sort_order, content_hash)
             VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *"
        )
        .bind(item_id)
        .bind(img.cos_key)
        .bind(img.cos_url)
        .bind(img.filename)
        .bind(img.image_type)
        .bind(sort_order)
        .bind(img.content_hash)
        .fetch_one(&mut *tx)
        .await?;
        inserted.push(row);
    }

    tx.commit().await?;
    Ok(inserted)
}

pub async fn delete_image(pool: &PgPool, item_id: Uuid, image_id: Uuid) -> Result<(), AppError> {
    sqlx::query("DELETE FROM prompt_item_images WHERE id = $1 AND prompt_item_id = $2")
        .bind(image_id)
        .bind(item_id)
        .execute(pool)
        .await?;
    Ok(())
}

/// 按 image_ids 顺序重写 sort_order（事务保证原子性）
pub async fn reorder_images(pool: &PgPool, item_id: Uuid, image_ids: Vec<Uuid>) -> Result<(), AppError> {
    let mut tx = pool.begin().await?;
    for (idx, image_id) in image_ids.into_iter().enumerate() {
        sqlx::query(
            "UPDATE prompt_item_images SET sort_order = $1 WHERE id = $2 AND prompt_item_id = $3"
        )
        .bind(idx as i32)
        .bind(image_id)
        .bind(item_id)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    Ok(())
}
