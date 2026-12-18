//! Secrets de l'utilisateur dans le trousseau du système.
//!
//! Le jeton de session Kaona et la clé d'API Immich ne sont plus rangés en clair dans la table
//! `settings` du catalogue : ils vont dans le Gestionnaire d'identification (Windows), le Trousseau
//! (macOS) ou le Secret Service (Linux), sous le compte de l'utilisateur.
//!
//! Le code ne contient que le nom des entrées, jamais leur valeur. Deux tiroirs distincts :
//! - `com.kaona.darkroom` pour les builds officiels (CI de release, `DARKROOM_OFFICIAL_BUILD=1`) ;
//! - `com.kaona.darkroom.local` pour tout autre build (poste de développement, installeur local).
//!
//! Une version officielle installée sur le poste du développeur ne voit donc pas ses secrets locaux.

use keyring::Entry;

const OFFICIAL_SERVICE: &str = "com.kaona.darkroom";
const LOCAL_SERVICE: &str = "com.kaona.darkroom.local";

/// Entrées connues du trousseau (lues et écrites par Rust).
const ALLOWED: &[&str] = &["kaona-session-token", "immich-api-key"];

/// Seules entrées accessibles depuis le frontend. la clé Immich n'en fait
/// plus partie ; Rust la range (`set_immich_credentials`) et s'en sert seul (`immich_api`, `immich:`).
const FRONTEND_ALLOWED: &[&str] = &["kaona-session-token"];

fn frontend_name(name: &str) -> Result<(), String> {
    if FRONTEND_ALLOWED.contains(&name) {
        Ok(())
    } else {
        Err(format!("secret inaccessible depuis l'interface : {name}"))
    }
}

/// Au-delà, le Gestionnaire d'identification de Windows refuse la valeur (2 560 octets en UTF-16).
const MAX_SECRET_CHARS: usize = 1200;

pub fn service() -> &'static str {
    service_for(option_env!("DARKROOM_OFFICIAL_BUILD"))
}

fn service_for(flag: Option<&str>) -> &'static str {
    match flag {
        Some("1") => OFFICIAL_SERVICE,
        _ => LOCAL_SERVICE,
    }
}

fn entry(name: &str) -> Result<Entry, String> {
    if !ALLOWED.contains(&name) {
        return Err(format!("secret inconnu : {name}"));
    }
    Entry::new(service(), name).map_err(|e| format!("trousseau indisponible : {e}"))
}

pub fn read(name: &str) -> Result<Option<String>, String> {
    match entry(name)?.get_password() {
        Ok(value) if value.is_empty() => Ok(None),
        Ok(value) => Ok(Some(value)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(format!("lecture du trousseau impossible : {e}")),
    }
}

pub fn write(name: &str, value: &str) -> Result<(), String> {
    if value.is_empty() {
        return delete(name);
    }
    if value.chars().count() > MAX_SECRET_CHARS {
        return Err("secret trop long pour le trousseau".into());
    }
    entry(name)?
        .set_password(value)
        .map_err(|e| format!("écriture dans le trousseau impossible : {e}"))
}

pub fn delete(name: &str) -> Result<(), String> {
    match entry(name)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("suppression dans le trousseau impossible : {e}")),
    }
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn secret_get(name: String) -> Result<Option<String>, String> {
    frontend_name(&name)?;
    blocking(move || read(&name)).await
}

#[tauri::command]
pub async fn secret_set(name: String, value: String) -> Result<(), String> {
    frontend_name(&name)?;
    blocking(move || write(&name, &value)).await
}

#[tauri::command]
pub async fn secret_delete(name: String) -> Result<(), String> {
    frontend_name(&name)?;
    blocking(move || delete(&name)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn local_builds_never_use_the_official_drawer() {
        assert_eq!(service_for(None), LOCAL_SERVICE);
        assert_eq!(service_for(Some("0")), LOCAL_SERVICE);
        assert_eq!(service_for(Some("")), LOCAL_SERVICE);
        assert_eq!(service_for(Some("1")), OFFICIAL_SERVICE);
        // Ce test tourne en local, sans la variable du workflow de release.
        assert_eq!(service(), LOCAL_SERVICE);
    }

    #[test]
    fn unknown_names_are_refused() {
        assert!(read("autre-chose").is_err());
        assert!(write("../kaona-session-token", "x").is_err());
        assert!(delete("").is_err());
    }

    #[test]
    fn immich_key_is_not_reachable_from_the_frontend() {
        // Les commandes refusent la clé Immich avant tout accès au trousseau.
        assert!(frontend_name("immich-api-key").is_err());
        assert!(frontend_name("kaona-session-token").is_ok());
        let rt = tauri::async_runtime::block_on(secret_get("immich-api-key".into()));
        assert!(rt.unwrap_err().contains("inaccessible"));
        let rt = tauri::async_runtime::block_on(secret_set("immich-api-key".into(), "x".into()));
        assert!(rt.unwrap_err().contains("inaccessible"));
        let rt = tauri::async_runtime::block_on(secret_delete("immich-api-key".into()));
        assert!(rt.unwrap_err().contains("inaccessible"));
    }

    #[test]
    fn oversized_values_are_refused_before_touching_the_keychain() {
        let long = "a".repeat(MAX_SECRET_CHARS + 1);
        assert_eq!(write("immich-api-key", &long).unwrap_err(), "secret trop long pour le trousseau");
    }

    /// Aller-retour réel dans le Gestionnaire d'identification, sur une entrée de test dédiée.
    #[cfg(target_os = "windows")]
    #[test]
    fn windows_credential_manager_round_trip() {
        let entry = Entry::new("com.kaona.darkroom.test", "round-trip").unwrap();
        entry.set_password("valeur-de-test").unwrap();
        assert_eq!(entry.get_password().unwrap(), "valeur-de-test");
        entry.delete_credential().unwrap();
        assert!(matches!(entry.get_password(), Err(keyring::Error::NoEntry)));
    }
}
