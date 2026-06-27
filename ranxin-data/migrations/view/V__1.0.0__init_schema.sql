-- ============================================================
-- ranxin-view 专属库 (SQLite: db_ranxin_view)
-- ============================================================
-- 引擎：SQLite (嵌入式)
-- 职责：博客文档、分类、看板娘后台账号
-- 抽离自：ranxin-view/server/src/db.rs
-- 注意：SQLite 不支持 gen_random_uuid() / TIMESTAMPTZ，
--       时间字段使用 datetime('now')，主键使用 AUTOINCREMENT
-- ============================================================

PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;

-- 后台账号表
CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL DEFAULT 'admin',
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 文档表
CREATE TABLE IF NOT EXISTS docs (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    slug       TEXT NOT NULL UNIQUE,
    title      TEXT NOT NULL,
    date       TEXT,
    tags       TEXT,
    category   TEXT NOT NULL,
    cover      TEXT,
    summary    TEXT,
    status     TEXT NOT NULL DEFAULT 'draft',
    file_path  TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 分类表
CREATE TABLE IF NOT EXISTS categories (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    slug        TEXT NOT NULL UNIQUE,
    title       TEXT NOT NULL,
    icon        TEXT DEFAULT '📁',
    description TEXT,
    dir_path    TEXT NOT NULL,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
