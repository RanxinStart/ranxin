use rusqlite::{Connection, Result};

pub fn init_db(db_path: &str) -> Result<Connection> {
    // Ensure parent directory exists
    if let Some(parent) = std::path::Path::new(db_path).parent() {
        std::fs::create_dir_all(parent).ok();
    }

    let conn = Connection::open(db_path)?;

    conn.execute_batch(
        "PRAGMA journal_mode=WAL;
         PRAGMA foreign_keys=ON;

         CREATE TABLE IF NOT EXISTS users (
             id INTEGER PRIMARY KEY AUTOINCREMENT,
             username TEXT NOT NULL UNIQUE,
             password_hash TEXT NOT NULL,
             role TEXT NOT NULL DEFAULT 'admin',
             created_at TEXT NOT NULL DEFAULT (datetime('now'))
         );

         CREATE TABLE IF NOT EXISTS docs (
             id INTEGER PRIMARY KEY AUTOINCREMENT,
             slug TEXT NOT NULL UNIQUE,
             title TEXT NOT NULL,
             date TEXT,
             tags TEXT,
             category TEXT NOT NULL,
             cover TEXT,
             summary TEXT,
             status TEXT NOT NULL DEFAULT 'draft',
             file_path TEXT NOT NULL,
             created_at TEXT NOT NULL DEFAULT (datetime('now')),
             updated_at TEXT NOT NULL DEFAULT (datetime('now'))
         );

         CREATE TABLE IF NOT EXISTS categories (
             id INTEGER PRIMARY KEY AUTOINCREMENT,
             slug TEXT NOT NULL UNIQUE,
             title TEXT NOT NULL,
             icon TEXT DEFAULT '📁',
             description TEXT,
             dir_path TEXT NOT NULL,
             created_at TEXT NOT NULL DEFAULT (datetime('now'))
         );",
    )?;

    Ok(conn)
}

pub fn ensure_admin(conn: &Connection, username: &str, password: &str) -> Result<()> {
    let count: i64 =
        conn.query_row("SELECT COUNT(*) FROM users WHERE username = ?1", [username], |r| r.get(0))?;

    if count == 0 {
        let hash = bcrypt::hash(password, 10).expect("bcrypt failed");
        conn.execute(
            "INSERT INTO users (username, password_hash, role) VALUES (?1, ?2, 'admin')",
            rusqlite::params![username, hash],
        )?;
        log::info!("Admin user '{}' created", username);
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_db() -> Connection {
        init_db(":memory:").expect("init db")
    }

    #[test]
    fn test_init_db_creates_tables() {
        let conn = test_db();

        // Verify tables exist by querying them
        let result = conn.execute("SELECT * FROM users WHERE 1=0", []);
        assert!(result.is_ok());

        let result = conn.execute("SELECT * FROM docs WHERE 1=0", []);
        assert!(result.is_ok());

        let result = conn.execute("SELECT * FROM categories WHERE 1=0", []);
        assert!(result.is_ok());
    }

    #[test]
    fn test_ensure_admin_creates_user() {
        let conn = test_db();
        ensure_admin(&conn, "testuser", "testpass").expect("ensure_admin failed");

        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM users WHERE username = 'testuser'", [], |r| r.get(0))
            .expect("query");
        assert_eq!(count, 1);
    }

    #[test]
    fn test_ensure_admin_idempotent() {
        let conn = test_db();
        ensure_admin(&conn, "admin", "pass1").expect("first");
        ensure_admin(&conn, "admin", "pass2").expect("second");

        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM users WHERE username = 'admin'", [], |r| r.get(0))
            .expect("query");
        assert_eq!(count, 1);
    }

    #[test]
    fn test_ensure_admin_password_is_hashed() {
        let conn = test_db();
        ensure_admin(&conn, "admin", "mypassword").expect("ensure");

        let hash: String = conn
            .query_row("SELECT password_hash FROM users WHERE username = 'admin'", [], |r| r.get(0))
            .expect("query");

        // Hash should not be the plain password
        assert_ne!(hash, "mypassword");
        // But should verify correctly
        assert!(bcrypt::verify("mypassword", &hash).expect("verify"));
    }
}
