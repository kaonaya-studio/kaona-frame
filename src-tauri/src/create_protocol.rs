//! le studio Animate (ex-Kaona Create) est servi depuis sa propre origine.
//!
//! - `kaona-create://localhost/…` sous macOS et Linux, `http://kaona-create.localhost/…` sous
//!   Windows (convention des protocoles Tauri). Frame est sur `tauri://localhost` /
//!   `http://tauri.localhost` : le cadre du studio est donc d'une **autre origine** que Frame et ne
//!   peut plus lire la page hôte ni ses objets JavaScript.
//! - L'IPC n'est **pas** absent du studio sur toutes les plateformes. Tauri marque ses scripts
//!   d'initialisation `for_main_frame_only` : d'après les sources de wry 0.57.1, macOS et Linux le
//!   respectent (non essayé dans l'application), mais **sous Windows wry les injecte aussi dans les
//!   sous-cadres** (`with_initialization_script_for_main_only`). Le studio y a donc son propre
//!   `__TAURI_INTERNALS__`, avec la clé d'invocation.
//! - Sous Windows, ses appels n'aboutissent pas parce que sa CSP n'autorise ni `ipc:` ni
//!   `http://ipc.localhost` : **ne pas les ajouter**, avec eux le studio commande la fenêtre. Le repli
//!   de Tauri par `window.ipc.postMessage` reste lui aussi sans effet ; explication probable : wry
//!   n'écoute que `WebMessageReceived` de la webview, pas celui des sous-cadres. `npm run verify:ipc`
//!   vérifie l'ensemble dans l'application, par l'effet sur la fenêtre.
//! - Seuls les fichiers de `create/` (copie de `public/create/` dans `dist/`) sont servis, par
//!   `AssetResolver` : les ressources embarquées dans l'exécutable en production, le dossier
//!   `frontendDist` en développement. Le chemin est validé avant (segments simples, pas de `..`, pas
//!   de `%`) parce que le repli de développement de Tauri ne filtre pas `..`.
//! - Chaque réponse porte sa CSP (`animate-csp.json`) : `connect-src` sans `ipc:`, `frame-ancestors`
//!   limité aux origines de Frame, et une CSP de worker sur les `.js`. `nosniff` partout.
//! - Les requêtes ne sont acceptées que de la fenêtre `main` et en `GET`.

use std::borrow::Cow;
use std::sync::OnceLock;

use tauri::http::{Request, Response, StatusCode};
use tauri::{Runtime, UriSchemeContext};

/// Nom du protocole (aussi utilisé par `frame-src` de `tauri.conf.json` et par le frontend).
pub const SCHEME: &str = "kaona-create";

/// Dossier des ressources du studio dans `dist/`.
const ASSET_PREFIX: &str = "create";

/// Profondeur maximale (`assets/x.js`, `fonts/x.woff2`).
const MAX_SEGMENTS: usize = 3;
const MAX_SEGMENT_LEN: usize = 128;

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct CspConfig {
    document: String,
    worker: String,
    frame_ancestors: Vec<String>,
    dev_frame_ancestors: Vec<String>,
}

fn csp_config() -> &'static CspConfig {
    static CFG: OnceLock<CspConfig> = OnceLock::new();
    CFG.get_or_init(|| {
        serde_json::from_str(include_str!("../animate-csp.json")).expect("animate-csp.json invalide")
    })
}

/// CSP d'une réponse du studio : `document` (HTML) ou `worker` (JS), plus `frame-ancestors`.
pub fn csp_for(kind: AssetKind, dev: bool) -> String {
    let cfg = csp_config();
    let base = match kind {
        AssetKind::Document => &cfg.document,
        AssetKind::Script => &cfg.worker,
        AssetKind::Other => &cfg.document,
    };
    let mut ancestors = cfg.frame_ancestors.clone();
    if dev {
        ancestors.extend(cfg.dev_frame_ancestors.iter().cloned());
    }
    format!("{base}; frame-ancestors {}", ancestors.join(" "))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AssetKind {
    Document,
    Script,
    Other,
}

/// Type MIME fixé par l'extension (liste fermée) ; tout le reste est refusé.
pub fn mime_for(path: &str) -> Option<(&'static str, AssetKind)> {
    let ext = path.rsplit_once('.')?.1.to_ascii_lowercase();
    Some(match ext.as_str() {
        "html" => ("text/html; charset=utf-8", AssetKind::Document),
        "js" | "mjs" => ("text/javascript; charset=utf-8", AssetKind::Script),
        "css" => ("text/css; charset=utf-8", AssetKind::Other),
        "wasm" => ("application/wasm", AssetKind::Other),
        "png" => ("image/png", AssetKind::Other),
        "jpg" | "jpeg" => ("image/jpeg", AssetKind::Other),
        "ico" => ("image/x-icon", AssetKind::Other),
        "webp" => ("image/webp", AssetKind::Other),
        "woff2" => ("font/woff2", AssetKind::Other),
        "woff" => ("font/woff", AssetKind::Other),
        "json" => ("application/json", AssetKind::Other),
        "txt" => ("text/plain; charset=utf-8", AssetKind::Other),
        _ => return None,
    })
}

/// Chemin de requête → chemin de ressource (`/create/…`), ou `None` s'il n'est pas sûr.
/// `/` sert `index.html`. Segments `[A-Za-z0-9._-]`, sans `.`/`..`, sans point initial.
pub fn asset_path(request_path: &str) -> Option<String> {
    let rel = request_path.strip_prefix('/').unwrap_or(request_path);
    let rel = if rel.is_empty() { "index.html" } else { rel };
    let segments: Vec<&str> = rel.split('/').collect();
    if segments.len() > MAX_SEGMENTS {
        return None;
    }
    for seg in &segments {
        if seg.is_empty()
            || seg.len() > MAX_SEGMENT_LEN
            || seg.starts_with('.')
            || !seg.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'))
        {
            return None;
        }
    }
    mime_for(rel)?;
    Some(format!("/{ASSET_PREFIX}/{rel}"))
}

fn respond(status: StatusCode, ctype: &str, csp: Option<String>, body: Vec<u8>) -> Response<Cow<'static, [u8]>> {
    let mut builder = Response::builder()
        .status(status)
        .header("Content-Type", ctype)
        .header("X-Content-Type-Options", "nosniff")
        .header("Cross-Origin-Resource-Policy", "same-origin")
        .header("Referrer-Policy", "no-referrer")
        .header("Cache-Control", "no-cache");
    if let Some(csp) = csp {
        builder = builder.header("Content-Security-Policy", csp);
    }
    builder.body(Cow::Owned(body)).unwrap()
}

fn not_found() -> Response<Cow<'static, [u8]>> {
    respond(StatusCode::NOT_FOUND, "text/plain", None, Vec::new())
}

/// Gestionnaire du protocole `kaona-create` (enregistré dans `lib.rs`).
pub fn handle<R: Runtime>(ctx: UriSchemeContext<'_, R>, request: Request<Vec<u8>>) -> Response<Cow<'static, [u8]>> {
    // Seule la fenêtre principale affiche le studio (pas le moniteur secondaire).
    if ctx.webview_label() != "main" || request.method() != tauri::http::Method::GET {
        return respond(StatusCode::FORBIDDEN, "text/plain", None, Vec::new());
    }
    let path = request.uri().path();
    let Some(asset) = asset_path(path) else {
        return not_found();
    };
    let Some((mime, kind)) = mime_for(&asset) else {
        return not_found();
    };
    let Some(found) = ctx.app_handle().asset_resolver().get(asset) else {
        return not_found();
    };
    respond(StatusCode::OK, mime, Some(csp_for(kind, tauri::is_dev())), found.bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serves_only_simple_paths_under_create() {
        assert_eq!(asset_path("/").as_deref(), Some("/create/index.html"));
        assert_eq!(asset_path("/index.html").as_deref(), Some("/create/index.html"));
        assert_eq!(asset_path("/frame-embed.js").as_deref(), Some("/create/frame-embed.js"));
        assert_eq!(asset_path("/assets/index-Ddc4VXZK.js").as_deref(), Some("/create/assets/index-Ddc4VXZK.js"));
        assert_eq!(asset_path("/fonts/inter-latin.woff2").as_deref(), Some("/create/fonts/inter-latin.woff2"));
        assert_eq!(
            asset_path("/assets/ort-wasm-simd-threaded.jsep-BAR87mbD.wasm").as_deref(),
            Some("/create/assets/ort-wasm-simd-threaded.jsep-BAR87mbD.wasm")
        );
    }

    #[test]
    fn rejects_traversal_and_odd_paths() {
        for p in [
            "/../index.html",
            "/assets/../../index.html",
            "/..",
            "/./index.html",
            "/.env",
            "/assets/.hidden.js",
            "//index.html",
            "/assets//x.js",
            "/%2e%2e/index.html",
            "/assets%2Fx.js",
            "/a\\b.js",
            "/C:/Windows/win.ini",
            "/a/b/c/d.js",
            "/index.exe",
            "/secret",
            "/x.svg",
            "/x.html?y",
        ] {
            assert!(asset_path(p).is_none(), "chemin accepté à tort : {p}");
        }
    }

    #[test]
    fn csp_never_grants_ipc_and_pins_frame_ancestors() {
        for kind in [AssetKind::Document, AssetKind::Script, AssetKind::Other] {
            for dev in [false, true] {
                let csp = csp_for(kind, dev);
                assert!(!csp.contains("ipc"), "{csp}");
                assert!(!csp.contains("immich"), "{csp}");
                assert!(!csp.contains("asset:"), "{csp}");
                assert!(!csp.contains("'unsafe-eval'"), "{csp}");
                assert!(csp.contains("frame-ancestors tauri://localhost http://tauri.localhost https://tauri.localhost"), "{csp}");
                assert_eq!(csp.contains("http://localhost:1425"), dev, "{csp}");
            }
        }
        let doc = csp_for(AssetKind::Document, false);
        assert!(doc.contains("connect-src 'self' blob: data:;"), "{doc}");
        assert!(!doc.contains("huggingface"), "{doc}");
        assert!(doc.contains("frame-src 'none'"), "{doc}");
        let worker = csp_for(AssetKind::Script, false);
        assert!(worker.contains("'wasm-unsafe-eval'"), "{worker}");
        assert!(worker.contains("https://huggingface.co"), "{worker}");
    }

    #[test]
    fn mime_is_fixed_by_extension() {
        assert_eq!(mime_for("/create/a.js").map(|m| m.1), Some(AssetKind::Script));
        assert_eq!(mime_for("/create/index.html").map(|m| m.1), Some(AssetKind::Document));
        assert_eq!(mime_for("/create/a.WASM").map(|m| m.0), Some("application/wasm"));
        assert!(mime_for("/create/a.svg").is_none());
        assert!(mime_for("/create/noext").is_none());
    }
}
