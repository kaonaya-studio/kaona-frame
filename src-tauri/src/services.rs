//! Origines des services Kaona, fixées à la compilation (`build.rs` les lit dans l'environnement ou dans
//! `.env.local`, ignoré par git). Aucune n'a de valeur dans le code : sans configuration la liste est vide
//! et tout ce qui en dépend est refusé.

/// `https://hôte` de kaona-api (comptes, mises à jour).
pub const API_ORIGIN: Option<&str> = option_env!("KAONA_API_ORIGIN");
/// `https://hôte` de Kaona OS (profils, relais des rapports).
pub const OS_ORIGIN: Option<&str> = option_env!("KAONA_OS_ORIGIN");

/// Origines réseau toujours autorisées sans confirmation (celles qui sont configurées).
pub fn builtin_origins() -> Vec<&'static str> {
    [API_ORIGIN, OS_ORIGIN].into_iter().flatten().collect()
}

/// Hôte (sans schéma) du canal officiel de mise à jour, ou `None` quand kaona-api n'est pas configuré.
pub fn update_host() -> Option<&'static str> {
    API_ORIGIN.and_then(|o| o.strip_prefix("https://"))
}
