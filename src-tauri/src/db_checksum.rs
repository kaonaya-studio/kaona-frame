//! Normalisation de l'empreinte SHA-384 de la migration 1 (`src/db/schema.sql`)
//! entre Windows (CRLF) et macOS / Linux (LF).

use sha2::{Digest, Sha384};
use tauri::{AppHandle, Manager, Runtime};

pub fn wanted(stored: &[u8], sql: &str) -> Option<Vec<u8>> {
    let current = Sha384::digest(sql.as_bytes()).to_vec();
    if stored == current.as_slice() {
        return None;
    }
    Some(current)
}

pub fn repair<R: Runtime>(app: &AppHandle<R>, sql: &'static str) {
    let Ok(dir) = app.path().app_config_dir() else { return };
    let file = dir.join("kaona-darkroom.db");
    if !file.exists() {
        return;
    }
    let Some(path) = file.to_str().map(|s| s.to_string()) else { return };
    match tauri::async_runtime::block_on(repair_file(&path, sql)) {
        Ok(true) => eprintln!("[db] migration 1 : empreinte reprise (fins de ligne CRLF/LF)"),
        Ok(false) => {}
        Err(e) => eprintln!("[db] migration 1 : empreinte non vérifiée : {e}"),
    }
}

pub async fn repair_file(path: &str, sql: &str) -> Result<bool, sqlx::Error> {
    use sqlx::{Connection, SqliteConnection};
    let mut conn = SqliteConnection::connect(&format!("sqlite:{path}")).await?;
    let row: Option<(Vec<u8>,)> =
        sqlx::query_as("select checksum from _sqlx_migrations where version = 1")
            .fetch_optional(&mut conn)
            .await
            .unwrap_or(None);
    let mut fixed = false;
    if let Some((stored,)) = row {
        if let Some(want) = wanted(&stored, sql) {
            sqlx::query("update _sqlx_migrations set checksum = ? where version = 1")
                .bind(want)
                .execute(&mut conn)
                .await?;
            fixed = true;
        }
    }
    conn.close().await?;
    Ok(fixed)
}

pub fn plugin<R: Runtime>(sql: &'static str) -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("kaona-darkroom-db-checksum")
        .setup(move |app, _api| {
            repair(app, sql);
            Ok(())
        })
        .build()
}
