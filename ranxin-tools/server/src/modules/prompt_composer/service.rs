use std::collections::{HashMap, HashSet};

use serde_json::{from_value, json, to_value, Value};
use sqlx::PgPool;
use uuid::Uuid;

use crate::error::AppError;

use super::model::{
    ComposerWorkspacePayload, SceneCategoryPayload, SceneComposerStatePayload,
    SceneEffectInstancePayload, SceneGraphLinkPayload, SceneGraphPositionPayload,
    SceneGraphStatePayload, SceneNodeInstancePayload, SceneTemplatePayload, SceneValuePayload,
    DEFAULT_WORKSPACE_SLUG,
};

#[derive(sqlx::FromRow)]
struct WorkspaceRow {
    id: Uuid,
    role_state: Value,
}

#[derive(sqlx::FromRow)]
struct CategoryRow {
    id: Uuid,
    name: String,
    sort_order: i32,
}

#[derive(sqlx::FromRow)]
struct ValueRow {
    id: Uuid,
    category_id: Uuid,
    name: String,
    content: String,
}

#[derive(sqlx::FromRow)]
struct NodeRow {
    id: Uuid,
    category_id: Uuid,
    value_id: Uuid,
    position_x: f64,
    position_y: f64,
}

#[derive(sqlx::FromRow)]
struct LinkRow {
    from_node_id: Uuid,
    to_node_id: Uuid,
}

#[derive(sqlx::FromRow)]
struct EffectRow {
    id: Uuid,
    kind: String,
    position_x: f64,
    position_y: f64,
}

#[derive(sqlx::FromRow)]
struct TemplateRow {
    id: Uuid,
    name: String,
    saved_at: chrono::DateTime<chrono::Utc>,
    scene_state: Value,
    graph_state: Value,
}

pub async fn load_workspace(pool: &PgPool) -> Result<ComposerWorkspacePayload, AppError> {
    let workspace = sqlx::query_as::<_, WorkspaceRow>(
        "SELECT id, role_state FROM composer_workspaces WHERE slug = $1",
    )
    .bind(DEFAULT_WORKSPACE_SLUG)
    .fetch_optional(pool)
    .await?;

    let Some(workspace) = workspace else {
        return Ok(ComposerWorkspacePayload::default());
    };

    let category_rows = sqlx::query_as::<_, CategoryRow>(
        "SELECT id, name, sort_order FROM composer_scene_categories
         WHERE workspace_id = $1 ORDER BY sort_order ASC, created_at ASC",
    )
    .bind(workspace.id)
    .fetch_all(pool)
    .await?;

    let value_rows = sqlx::query_as::<_, ValueRow>(
        "SELECT v.id, v.category_id, v.name, v.content, v.sort_order
         FROM composer_scene_values v
         JOIN composer_scene_categories c ON c.id = v.category_id
         WHERE c.workspace_id = $1
         ORDER BY c.sort_order ASC, v.sort_order ASC, v.created_at ASC",
    )
    .bind(workspace.id)
    .fetch_all(pool)
    .await?;

    let node_rows = sqlx::query_as::<_, NodeRow>(
        "SELECT id, category_id, value_id, position_x, position_y
         FROM composer_scene_nodes WHERE workspace_id = $1 ORDER BY created_at ASC",
    )
    .bind(workspace.id)
    .fetch_all(pool)
    .await?;

    let link_rows = sqlx::query_as::<_, LinkRow>(
        "SELECT from_node_id, to_node_id FROM composer_graph_links WHERE workspace_id = $1",
    )
    .bind(workspace.id)
    .fetch_all(pool)
    .await?;

    let effect_rows = sqlx::query_as::<_, EffectRow>(
        "SELECT id, kind, position_x, position_y FROM composer_scene_effects
         WHERE workspace_id = $1 ORDER BY created_at ASC",
    )
    .bind(workspace.id)
    .fetch_all(pool)
    .await?;

    let template_rows = sqlx::query_as::<_, TemplateRow>(
        "SELECT id, name, saved_at, scene_state, graph_state
         FROM composer_templates WHERE workspace_id = $1 ORDER BY saved_at DESC",
    )
    .bind(workspace.id)
    .fetch_all(pool)
    .await?;

    let mut categories: Vec<SceneCategoryPayload> = category_rows
        .into_iter()
        .map(|row| SceneCategoryPayload {
            id: row.id,
            name: row.name,
            order: row.sort_order,
            values: Vec::new(),
        })
        .collect();
    let category_map: HashMap<Uuid, usize> = categories
        .iter()
        .enumerate()
        .map(|(index, item)| (item.id, index))
        .collect();

    for row in value_rows {
        if let Some(index) = category_map.get(&row.category_id) {
            categories[*index].values.push(SceneValuePayload {
                id: row.id,
                name: row.name,
                desc: row.content,
            });
        }
    }

    let mut instances = Vec::new();
    let mut positions = HashMap::new();
    let mut slots = HashMap::new();
    for row in node_rows {
        positions.insert(
            row.id,
            SceneGraphPositionPayload {
                x: row.position_x,
                y: row.position_y,
            },
        );
        slots.insert(row.category_id.to_string(), row.value_id.to_string());
        instances.push(SceneNodeInstancePayload {
            id: row.id,
            category_id: row.category_id,
            value_id: row.value_id,
        });
    }

    let links = link_rows
        .into_iter()
        .map(|row| SceneGraphLinkPayload {
            from: row.from_node_id,
            to: row.to_node_id,
        })
        .collect();

    let mut effects = Vec::new();
    for row in effect_rows {
        positions.insert(
            row.id,
            SceneGraphPositionPayload {
                x: row.position_x,
                y: row.position_y,
            },
        );
        effects.push(SceneEffectInstancePayload {
            id: row.id,
            kind: row.kind,
        });
    }

    let mut templates = Vec::new();
    for row in template_rows {
        let state: SceneComposerStatePayload = from_value(row.scene_state).unwrap_or_default();
        let graph: SceneGraphStatePayload = from_value(row.graph_state).unwrap_or_default();
        templates.push(SceneTemplatePayload {
            id: row.id,
            name: row.name,
            saved_at: row.saved_at,
            state,
            graph,
        });
    }

    Ok(ComposerWorkspacePayload {
        role: workspace.role_state,
        scene: SceneComposerStatePayload {
            categories,
            slots,
            instances,
        },
        graph: SceneGraphStatePayload {
            positions,
            links,
            effects,
        },
        templates,
    })
}

pub async fn save_workspace(
    pool: &PgPool,
    payload: ComposerWorkspacePayload,
) -> Result<(), AppError> {
    validate_payload(&payload)?;

    let mut tx = pool.begin().await?;
    let workspace_id: Uuid = sqlx::query_scalar(
        "INSERT INTO composer_workspaces (slug, role_state)
         VALUES ($1, $2)
         ON CONFLICT (slug) DO UPDATE SET role_state = EXCLUDED.role_state, updated_at = NOW()
         RETURNING id",
    )
    .bind(DEFAULT_WORKSPACE_SLUG)
    .bind(&payload.role)
    .fetch_one(&mut *tx)
    .await?;

    sqlx::query("DELETE FROM composer_graph_links WHERE workspace_id = $1")
        .bind(workspace_id)
        .execute(&mut *tx)
        .await?;
    sqlx::query(
        "DELETE FROM composer_scene_links WHERE from_node_id IN
           (SELECT id FROM composer_scene_nodes WHERE workspace_id = $1)
         OR to_node_id IN (SELECT id FROM composer_scene_nodes WHERE workspace_id = $1)",
    )
    .bind(workspace_id)
    .execute(&mut *tx)
    .await?;
    sqlx::query("DELETE FROM composer_scene_effects WHERE workspace_id = $1")
        .bind(workspace_id)
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM composer_scene_nodes WHERE workspace_id = $1")
        .bind(workspace_id)
        .execute(&mut *tx)
        .await?;
    sqlx::query(
        "DELETE FROM composer_scene_values WHERE category_id IN
           (SELECT id FROM composer_scene_categories WHERE workspace_id = $1)",
    )
    .bind(workspace_id)
    .execute(&mut *tx)
    .await?;
    sqlx::query("DELETE FROM composer_templates WHERE workspace_id = $1")
        .bind(workspace_id)
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM composer_scene_categories WHERE workspace_id = $1")
        .bind(workspace_id)
        .execute(&mut *tx)
        .await?;

    for category in &payload.scene.categories {
        sqlx::query(
            "INSERT INTO composer_scene_categories (id, workspace_id, name, sort_order)
             VALUES ($1, $2, $3, $4)",
        )
        .bind(category.id)
        .bind(workspace_id)
        .bind(&category.name)
        .bind(category.order)
        .execute(&mut *tx)
        .await?;
        for (index, value) in category.values.iter().enumerate() {
            sqlx::query(
                "INSERT INTO composer_scene_values (id, category_id, name, content, sort_order)
                 VALUES ($1, $2, $3, $4, $5)",
            )
            .bind(value.id)
            .bind(category.id)
            .bind(&value.name)
            .bind(&value.desc)
            .bind(index as i32)
            .execute(&mut *tx)
            .await?;
        }
    }

    for instance in &payload.scene.instances {
        let position = payload
            .graph
            .positions
            .get(&instance.id)
            .copied()
            .unwrap_or_default();
        sqlx::query(
            "INSERT INTO composer_scene_nodes
               (id, workspace_id, category_id, value_id, position_x, position_y)
             VALUES ($1, $2, $3, $4, $5, $6)",
        )
        .bind(instance.id)
        .bind(workspace_id)
        .bind(instance.category_id)
        .bind(instance.value_id)
        .bind(position.x)
        .bind(position.y)
        .execute(&mut *tx)
        .await?;
    }

    for effect in &payload.graph.effects {
        let position = payload
            .graph
            .positions
            .get(&effect.id)
            .copied()
            .unwrap_or_default();
        sqlx::query(
            "INSERT INTO composer_scene_effects
               (id, workspace_id, kind, position_x, position_y)
             VALUES ($1, $2, $3, $4, $5)",
        )
        .bind(effect.id)
        .bind(workspace_id)
        .bind(&effect.kind)
        .bind(position.x)
        .bind(position.y)
        .execute(&mut *tx)
        .await?;
    }

    for link in &payload.graph.links {
        sqlx::query(
            "INSERT INTO composer_graph_links (workspace_id, from_node_id, to_node_id)
             VALUES ($1, $2, $3)",
        )
        .bind(workspace_id)
        .bind(link.from)
        .bind(link.to)
        .execute(&mut *tx)
        .await?;
    }

    let role_state = to_value(&payload.role)
        .map_err(|error| AppError::Internal(format!("角色状态序列化失败：{error}")))?;
    for template in &payload.templates {
        let scene_state = to_value(&template.state)
            .map_err(|error| AppError::Internal(format!("模板场景状态序列化失败：{error}")))?;
        let graph_state = to_value(&template.graph)
            .map_err(|error| AppError::Internal(format!("模板节点图序列化失败：{error}")))?;
        sqlx::query(
            "INSERT INTO composer_templates
               (id, workspace_id, name, role_state, scene_state, graph_state, saved_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7)",
        )
        .bind(template.id)
        .bind(workspace_id)
        .bind(&template.name)
        .bind(&role_state)
        .bind(&scene_state)
        .bind(&graph_state)
        .bind(template.saved_at)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    Ok(())
}

fn validate_payload(payload: &ComposerWorkspacePayload) -> Result<(), AppError> {
    let mut category_ids = HashSet::new();
    let mut value_ids = HashSet::new();
    let mut value_to_category = HashMap::new();
    for category in &payload.scene.categories {
        if !category_ids.insert(category.id) {
            return Err(AppError::BadRequest("存在重复的分类 ID".to_string()));
        }
        for value in &category.values {
            if !value_ids.insert(value.id) {
                return Err(AppError::BadRequest("存在重复的具体值 ID".to_string()));
            }
            value_to_category.insert(value.id, category.id);
        }
    }

    let mut node_ids = HashSet::new();
    for instance in &payload.scene.instances {
        if !node_ids.insert(instance.id) {
            return Err(AppError::BadRequest("存在重复的节点 ID".to_string()));
        }
        if value_to_category.get(&instance.value_id) != Some(&instance.category_id) {
            return Err(AppError::BadRequest("节点引用了不存在的分类或具体值".to_string()));
        }
    }
    for effect in &payload.graph.effects {
        if !node_ids.insert(effect.id) {
            return Err(AppError::BadRequest("存在重复的节点 ID".to_string()));
        }
        if effect.kind != "no-wrap" && effect.kind != "dedupe-lines" {
            return Err(AppError::BadRequest("未知的效果器类型".to_string()));
        }
    }
    if payload.graph.links.len() > 1_000 {
        return Err(AppError::BadRequest("连线数量超过上限".to_string()));
    }
    for link in &payload.graph.links {
        if !node_ids.contains(&link.from) || !node_ids.contains(&link.to) {
            return Err(AppError::BadRequest("连线引用了不存在的节点".to_string()));
        }
    }

    let mut template_ids = HashSet::new();
    for template in &payload.templates {
        if !template_ids.insert(template.id) {
            return Err(AppError::BadRequest("存在重复的模板 ID".to_string()));
        }
    }

    let raw = json!(&payload.role);
    if !raw.is_object() {
        return Err(AppError::BadRequest("角色构建状态必须是对象".to_string()));
    }
    Ok(())
}
