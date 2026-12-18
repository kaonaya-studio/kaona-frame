//! Accès SQL du frontend au catalogue.
//!
//! Le plugin SQL reste chargé pour les migrations et le préchargement, mais aucune de ses commandes
//! n'est exposée : `load` ouvrait ou créait une base à n'importe quel chemin absolu, et `execute`
//! permettait `ATTACH` / `VACUUM INTO`, donc l'écriture d'un fichier n'importe où.
//! Ces deux commandes travaillent sur le seul fichier du catalogue, avec `SQLITE_LIMIT_ATTACHED = 0`.

use serde::Serialize;
use serde_json::{Map, Value as JsonValue};
use sqlx::sqlite::{SqliteConnectOptions, SqlitePool, SqlitePoolOptions, SqliteRow};
use sqlx::{Column, Row, TypeInfo, ValueRef};
use std::path::Path;
use tauri::{AppHandle, Manager, Runtime, State};

pub struct CatalogDb(pub SqlitePool);

pub async fn open_pool(path: &Path) -> Result<SqlitePool, sqlx::Error> {
    let opts = SqliteConnectOptions::new().filename(path).create_if_missing(true);
    SqlitePoolOptions::new()
        .max_connections(4)
        .after_connect(|conn, _meta| {
            Box::pin(async move {
                let mut handle = conn.lock_handle().await?;
                // SAFETY : poignée valide pendant toute la durée du verrou ; appel en lecture/écriture
                // d'une limite de connexion, sans effet sur la mémoire gérée par sqlx.
                unsafe {
                    libsqlite3_sys::sqlite3_limit(handle.as_raw_handle().as_ptr(), libsqlite3_sys::SQLITE_LIMIT_ATTACHED, 0);
                }
                Ok(())
            })
        })
        .connect_with(opts)
        .await
}

pub fn setup<R: Runtime>(app: &AppHandle<R>) -> Result<(), String> {
    let path = app
        .path()
        .app_config_dir()
        .map_err(|e| e.to_string())?
        .join("kaona-darkroom.db");
    let pool = tauri::async_runtime::block_on(open_pool(&path)).map_err(|e| format!("catalogue SQLite indisponible : {e}"))?;
    app.manage(CatalogDb(pool));
    Ok(())
}

fn bind_all<'q>(
    mut query: sqlx::query::Query<'q, sqlx::Sqlite, sqlx::sqlite::SqliteArguments<'q>>,
    values: Vec<JsonValue>,
) -> sqlx::query::Query<'q, sqlx::Sqlite, sqlx::sqlite::SqliteArguments<'q>> {
    // Même conversion que `tauri-plugin-sql` 2.6 (chaînes, nombres en f64, le reste en JSON texte).
    for value in values {
        query = match value {
            JsonValue::Null => query.bind(None::<String>),
            JsonValue::String(s) => query.bind(s),
            JsonValue::Number(n) => query.bind(n.as_f64().unwrap_or_default()),
            other => query.bind(other.to_string()),
        };
    }
    query
}

fn row_to_json(row: &SqliteRow) -> Map<String, JsonValue> {
    let mut out = Map::new();
    for (i, column) in row.columns().iter().enumerate() {
        let value = match row.try_get_raw(i) {
            Ok(raw) if raw.is_null() => JsonValue::Null,
            Ok(raw) => match raw.type_info().name() {
                "INTEGER" | "NUMERIC" | "BOOLEAN" => row.try_get::<i64, _>(i).map(JsonValue::from).unwrap_or(JsonValue::Null),
                "REAL" => row.try_get::<f64, _>(i).map(JsonValue::from).unwrap_or(JsonValue::Null),
                "BLOB" => row
                    .try_get::<Vec<u8>, _>(i)
                    .map(|b| JsonValue::Array(b.into_iter().map(JsonValue::from).collect()))
                    .unwrap_or(JsonValue::Null),
                _ => row.try_get::<String, _>(i).map(JsonValue::String).unwrap_or(JsonValue::Null),
            },
            Err(_) => JsonValue::Null,
        };
        out.insert(column.name().to_string(), value);
    }
    out
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecuteResult {
    rows_affected: u64,
    last_insert_id: i64,
}

#[tauri::command]
pub async fn db_execute(db: State<'_, CatalogDb>, query: String, values: Vec<JsonValue>) -> Result<ExecuteResult, String> {
    let res = bind_all(sqlx::query(&query), values)
        .execute(&db.0)
        .await
        .map_err(|e| e.to_string())?;
    Ok(ExecuteResult { rows_affected: res.rows_affected(), last_insert_id: res.last_insert_rowid() })
}

#[tauri::command]
pub async fn db_select(db: State<'_, CatalogDb>, query: String, values: Vec<JsonValue>) -> Result<Vec<Map<String, JsonValue>>, String> {
    let rows = bind_all(sqlx::query(&query), values)
        .fetch_all(&db.0)
        .await
        .map_err(|e| e.to_string())?;
    Ok(rows.iter().map(row_to_json).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn attach_and_vacuum_into_are_blocked() {
        let dir = std::env::temp_dir().join(format!("kaona-catalog-db-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let db = dir.join("catalog.db");
        let outside = dir.join("evil.db");
        let pool = tauri::async_runtime::block_on(open_pool(&db)).unwrap();
        tauri::async_runtime::block_on(async {
            sqlx::query("create table if not exists t (k text, v real)").execute(&pool).await.unwrap();
            let q = bind_all(sqlx::query("insert into t (k, v) values ($1, $2)"), vec![JsonValue::from("a"), JsonValue::from(2)]);
            q.execute(&pool).await.unwrap();
            let rows = sqlx::query("select * from t").fetch_all(&pool).await.unwrap();
            let json = row_to_json(&rows[0]);
            assert_eq!(json["k"], JsonValue::from("a"));
            assert_eq!(json["v"], JsonValue::from(2.0));

            let attach = format!("attach database '{}' as x", outside.display());
            let err = sqlx::query(&attach).execute(&pool).await.expect_err("ATTACH accepté").to_string();
            assert!(err.contains("too many attached databases"), "refus inattendu : {err}");
            let vacuum = format!("vacuum into '{}'", outside.display());
            let err = sqlx::query(&vacuum).execute(&pool).await.expect_err("VACUUM INTO accepté").to_string();
            assert!(err.contains("attached"), "refus inattendu : {err}");
            pool.close().await;
        });
        assert!(!outside.exists(), "un fichier a été créé hors du catalogue");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
