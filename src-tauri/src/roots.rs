//! Périmètre disque et réseau de la webview.
//!
//! Le frontend ne peut atteindre que les chemins placés sous une racine autorisée et les
//! origines réseau autorisées. Ces listes ne sont alimentées que par des sources que le
//! JavaScript ne peut pas forger :
//! - dialogues natifs ouverts côté Rust (`pick_paths`) ;
//! - arguments de lancement, association de fichiers, instance unique, glisser-déposer natif ;
//! - dossiers propres à l'application (exports, photothèque, Looks, Kaona Create, aperçus) ;
//! - reprise unique du catalogue au premier lancement de la version qui introduit ce contrôle ;
//! - confirmation native explicite de l'utilisateur (`request_path_access`, `authorize_network_origin`).
//!
//! La liste persistée (`allowed-roots.json`) vit dans le dossier de configuration de l'application,
//! qui est lui-même interdit au frontend : un script ne peut donc pas s'y ajouter des droits.

use std::collections::HashSet;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, Runtime};

const ROOTS_FILE: &str = "allowed-roots.json";
const MAX_FILE_ENTRIES: usize = 4000;
/// Préfixe d'erreur lu par `src/hosts/host-tauri.js` pour proposer une confirmation native.
pub const DENIED_PREFIX: &str = "KAONA_ACCESS_DENIED";
/// Préfixe d'erreur pour un chemin qui ne sera jamais accordé (aucune confirmation proposée).
pub const FORBIDDEN_PREFIX: &str = "KAONA_ACCESS_FORBIDDEN";

/// kaona-api lancé en local (`npm run dev` de kaona-api, port 8788). ces
/// origines ne sont plus dans la capability de production ; elles sont ajoutées à l'exécution dans
/// les builds de développement seulement (`cfg!(debug_assertions)`). Dans une version publiée, une
/// adresse Kaona ID personnalisée en `localhost:8788` passe par la confirmation native, comme
/// n'importe quel autre serveur.
pub const DEV_ORIGINS: [&str; 2] = ["http://localhost:8788", "http://127.0.0.1:8788"];

/// Origine autorisée sans confirmation : les hôtes Kaona configurés au build (`services.rs`, les mêmes
/// que ceux de la capacité générée par `build.rs`), et en développement le kaona-api local.
pub fn builtin_origin(origin: &str, dev_build: bool) -> bool {
    builtin_origin_in(origin, &crate::services::builtin_origins(), dev_build)
}

/// Même règle sur une liste d'origines donnée : une liste vide n'autorise aucun hôte Kaona.
fn builtin_origin_in(origin: &str, configured: &[&str], dev_build: bool) -> bool {
    configured.contains(&origin) || (dev_build && DEV_ORIGINS.contains(&origin))
}

/// Extensions refusées en écriture, même sous une racine autorisée : un fichier de ce type
/// déposé par un script pourrait être lancé par l'utilisateur ou par le système.
const EXECUTABLE_EXTENSIONS: &[&str] = &[
    "exe", "com", "bat", "cmd", "ps1", "psm1", "psd1", "vbs", "vbe", "js", "jse", "mjs", "wsf", "wsh",
    "hta", "msi", "msp", "msix", "appx", "scr", "pif", "lnk", "url", "cpl", "dll", "sys", "drv", "ocx",
    "reg", "inf", "jar", "py", "pyw", "app", "command", "tool", "sh", "bash", "zsh", "fish", "csh",
    "desktop", "appimage", "run", "bin", "elf", "so", "dylib", "kext", "pkg", "dmg", "plist",
    "scf", "library-ms", "settingcontent-ms", "website", "application", "gadget", "workflow",
    // aide compilée, console MMC, ClickOnce, complément Excel, composants
    // de script, recherches et connecteurs Windows, pack de diagnostic, PowerShell, Java Web Start,
    // XBAP, VBScript et Windows Script.
    "chm", "msc", "appref-ms", "xll", "wsc", "sct", "search-ms", "searchconnector-ms", "diagcab",
    "ps1xml", "ps2", "ps2xml", "psc1", "psc2", "jnlp", "xbap", "vb", "ws", "mst", "msh", "msh1",
    "msh2", "mshxml", "msh1xml", "msh2xml", "cer", "crt", "der", "ins", "isp", "its", "mau", "mda",
    "mdb", "mde", "mdt", "mdw", "mdz", "ops", "prf", "prg", "pst", "sldm", "xlam", "ppam",
];

/// Noms de fichiers que le système interprète, refusés quelle que soit l'extension :
/// `desktop.ini` peut pointer l'icône d'un dossier vers un partage UNC, `autorun.inf` lance un programme.
const SYSTEM_FILE_NAMES: &[&str] = &["desktop.ini", "autorun.inf", "folder.htt", ".directory"];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Access {
    Read,
    Write,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct RootEntry {
    pub path: PathBuf,
    pub dir: bool,
    pub write: bool,
    #[serde(default)]
    pub origin: String,
}

/// Serveur Immich tel qu'il est persisté : l'adresse seule. La clé reste dans le trousseau
/// (`secret_store`, entrée `immich-api-key`) et n'est relue qu'au moment de servir `immich:`.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
struct ImmichServer {
    base_url: String,
    /// Champ écrit par les versions 2.3.x à 2.4.0 : lu une dernière fois pour être retiré du fichier,
    /// jamais réécrit.
    #[serde(default, rename = "api_key", skip_serializing)]
    legacy_api_key: Option<String>,
}

/// Adresse et clé Immich lues dans l'ancienne configuration du catalogue (reprise unique).
#[derive(Clone, Debug, Default)]
struct ImmichCredentials {
    base_url: String,
    api_key: String,
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct Persisted {
    #[serde(default)]
    version: u32,
    #[serde(default)]
    catalog_migrated: bool,
    #[serde(default)]
    roots: Vec<RootEntry>,
    #[serde(default)]
    origins: Vec<String>,
    #[serde(default)]
    immich: Option<ImmichServer>,
}

/// Dossier interdit, avec ou sans lecture.
#[derive(Clone, Debug)]
pub struct DeniedDir {
    pub path: PathBuf,
    pub write_only: bool,
}

#[derive(Default)]
struct Inner {
    persisted: Persisted,
    /// Racines recalculées à chaque lancement, jamais persistées (dossiers de l'app, DCIM détectés).
    session: Vec<RootEntry>,
    refused_paths: HashSet<PathBuf>,
    refused_origins: HashSet<String>,
    dropped: Vec<String>,
    /// Clé Immich gardée en mémoire seulement : repli quand le trousseau est indisponible
    /// (`secret-settings.js` garde alors la clé dans le catalogue). Jamais écrite sur disque.
    immich_key: Option<String>,
}

pub struct AllowedRoots {
    inner: Mutex<Inner>,
    file: Option<PathBuf>,
    denied: Vec<DeniedDir>,
    /// Une seule confirmation native à la fois.
    prompt: Mutex<()>,
}

// ---------------------------------------------------------------------------
// Résolution et contrôle (fonctions pures, testées)
// ---------------------------------------------------------------------------

fn canonical(p: &Path) -> std::io::Result<PathBuf> {
    dunce::canonicalize(p)
}

fn is_sep(b: u8) -> bool {
    b == b'\\' || b == b'/'
}

/// Chemin réseau Windows (UNC) : `\\serveur\partage`, `//serveur/partage`, `\\?\UNC\serveur\partage`.
///
/// Testé sur le texte brut, avant tout accès au système de fichiers : sous Windows, la simple
/// existence d'un tel chemin ouvre une session SMB (ou WebDAV) vers le serveur et lui présente le
/// hash NTLMv2 de l'utilisateur. Fonction pure, appliquée sur toutes les plateformes : un
/// catalogue .lrcat écrit sous Windows peut être ouvert ailleurs.
pub fn is_unc_text(text: &str) -> bool {
    let b = text.trim_start().as_bytes();
    if b.len() < 2 || !is_sep(b[0]) || !is_sep(b[1]) {
        return false;
    }
    // `\\?\…` (verbatim) et `\\.\…` (périphérique) : seul `…\UNC\…` désigne le réseau.
    if b.len() >= 4 && (b[2] == b'?' || b[2] == b'.') && is_sep(b[3]) {
        return b.len() >= 8 && b[4..7].eq_ignore_ascii_case(b"unc") && is_sep(b[7]);
    }
    true
}

fn is_device_text(text: &str) -> bool {
    let b = text.trim_start().as_bytes();
    let device = b.len() >= 4 && is_sep(b[0]) && is_sep(b[1]) && b[2] == b'.' && is_sep(b[3]);
    device || text.trim_start().to_ascii_lowercase().replace('/', "\\").starts_with(r"\\?\globalroot")
}

/// Forme comparable d'un chemin UNC, sans accès disque : `[serveur, partage, …]` en minuscules.
/// `None` si le chemin n'est pas UNC, ou s'il contient `.`, `..`, un composant vide ou un `:`.
fn unc_components(text: &str) -> Option<Vec<String>> {
    if !is_unc_text(text) {
        return None;
    }
    let t = text.trim_start();
    let b = t.as_bytes();
    // `is_unc_text` garantit au moins 8 octets pour la forme verbatim (`\\?\UNC\`).
    let verbatim = b.len() >= 4 && (b[2] == b'?' || b[2] == b'.') && is_sep(b[3]);
    let rest = if verbatim { &t[8..] } else { &t[2..] };
    let rest = rest.trim_end_matches(['\\', '/']);
    let parts: Vec<String> = rest.split(['\\', '/']).map(str::to_lowercase).collect();
    if parts.len() < 2 || parts.iter().any(|p| p.is_empty() || p == "." || p == ".." || p.contains(':')) {
        return None;
    }
    Some(parts)
}

/// Un chemin UNC n'est accepté que sous un partage déjà accordé par une source native
/// (dialogue, glisser-déposer, « Ouvrir avec ») : la connexion a alors déjà eu lieu, à la demande
/// de l'utilisateur. Comparaison purement lexicale.
fn unc_under_roots(text: &str, parts: &[&[RootEntry]]) -> bool {
    let Some(target) = unc_components(text) else {
        return false;
    };
    parts.iter().flat_map(|p| p.iter()).any(|r| {
        unc_components(&r.path.to_string_lossy()).is_some_and(|root| {
            if r.dir { target.starts_with(&root) } else { target == root }
        })
    })
}

/// Résout un chemin absolu : le plus long ancêtre existant est canonisé (liens symboliques et
/// jonctions résolus, `..` appliqués), puis les composants restants sont ajoutés tels quels.
/// Refuse les chemins relatifs, les composants `..` / `.` dans la partie inexistante,
/// les liens pendants, les flux NTFS (`:`), les chemins de périphérique Windows et les chemins
/// réseau UNC, ces derniers avant tout accès disque.
pub fn resolve(raw: &Path) -> Result<PathBuf, String> {
    if is_unc_text(&raw.to_string_lossy()) {
        return Err("chemin réseau (UNC) refusé".into());
    }
    resolve_trusted(raw)
}

/// Comme `resolve`, sans le refus des chemins UNC : réservé aux chemins venus d'une source native
/// ou déjà résolus (un lecteur réseau mappé se canonise en `\\serveur\partage\…`).
fn resolve_trusted(raw: &Path) -> Result<PathBuf, String> {
    let text = raw.to_string_lossy();
    if text.trim().is_empty() {
        return Err("chemin vide".into());
    }
    if is_device_text(&text) {
        return Err("chemin de périphérique refusé".into());
    }
    if !raw.is_absolute() {
        return Err("chemin relatif refusé".into());
    }
    let mut tail: Vec<std::ffi::OsString> = Vec::new();
    let mut cur: PathBuf = raw.to_path_buf();
    loop {
        match canonical(&cur) {
            Ok(base) => {
                let mut out = base;
                for part in tail.iter().rev() {
                    out.push(part);
                }
                return Ok(out);
            }
            Err(_) => {
                // Lien pendant : écrire « à travers » le suivrait hors de la racine.
                if fs::symlink_metadata(&cur).is_ok() {
                    return Err("lien symbolique sans cible refusé".into());
                }
                let Some(name) = cur.file_name() else {
                    return Err("chemin non résolu".into());
                };
                match cur.components().next_back() {
                    Some(Component::Normal(_)) => {}
                    _ => return Err("composant de chemin refusé".into()),
                }
                if name.to_string_lossy().contains(':') {
                    return Err("nom de fichier avec « : » refusé".into());
                }
                tail.push(name.to_os_string());
                let Some(parent) = cur.parent() else {
                    return Err("chemin non résolu".into());
                };
                cur = parent.to_path_buf();
            }
        }
    }
}

/// Nom de fichier tel que Windows le créera (points et espaces finaux retirés).
fn effective_extension(path: &Path) -> Option<String> {
    let name = path.file_name()?.to_string_lossy();
    let trimmed = name.trim_end_matches(['.', ' ']);
    let (_, ext) = trimmed.rsplit_once('.')?;
    Some(ext.to_ascii_lowercase())
}

pub fn is_executable_name(path: &Path) -> bool {
    if path
        .file_name()
        .map(|n| n.to_string_lossy().contains(':'))
        .unwrap_or(false)
    {
        return true;
    }
    if let Some(name) = path.file_name() {
        let name = name.to_string_lossy().trim_end_matches(['.', ' ']).to_ascii_lowercase();
        if SYSTEM_FILE_NAMES.contains(&name.as_str()) {
            return true;
        }
    }
    effective_extension(path).is_some_and(|e| EXECUTABLE_EXTENSIONS.contains(&e.as_str()))
}

fn under_denied(target: &Path, denied: &[DeniedDir], access: Access) -> bool {
    denied
        .iter()
        .any(|d| (access == Access::Write || !d.write_only) && target.starts_with(&d.path))
}

fn covered(parts: &[&[RootEntry]], target: &Path, access: Access) -> bool {
    parts.iter().flat_map(|p| p.iter()).any(|r| {
        (access == Access::Read || r.write)
            && if r.dir { target.starts_with(&r.path) } else { target == r.path }
    })
}

#[derive(Debug, PartialEq, Eq)]
pub enum Verdict {
    Allowed(PathBuf),
    /// Hors des racines : une confirmation native peut être proposée.
    Denied(PathBuf),
    /// Jamais accordé (dossier sensible, exécutable, chemin invalide).
    Forbidden(String),
}

#[cfg(test)]
pub fn evaluate(roots: &[RootEntry], denied: &[DeniedDir], raw: &Path, access: Access) -> Verdict {
    match resolve(raw) {
        Ok(target) => judge(&[roots], denied, target, access),
        Err(e) => Verdict::Forbidden(e),
    }
}

/// Décision sur un chemin déjà résolu (sans accès disque, appelée sous le verrou).
fn judge(parts: &[&[RootEntry]], denied: &[DeniedDir], target: PathBuf, access: Access) -> Verdict {
    if under_denied(&target, denied, access) {
        return Verdict::Forbidden("dossier protégé".into());
    }
    if access == Access::Write {
        if is_executable_name(&target) {
            return Verdict::Forbidden("type de fichier exécutable".into());
        }
        // Fichiers cachés directement dans le dossier personnel (.bashrc, .profile, …).
        if let (Some(home), Some(parent), Some(name)) = (home_dir(), target.parent(), target.file_name()) {
            if parent == home.as_path() && name.to_string_lossy().starts_with('.') {
                return Verdict::Forbidden("fichier de configuration du shell".into());
            }
        }
    }
    if covered(parts, &target, access) {
        Verdict::Allowed(target)
    } else {
        Verdict::Denied(target)
    }
}

fn home_dir() -> Option<&'static PathBuf> {
    static HOME: std::sync::OnceLock<Option<PathBuf>> = std::sync::OnceLock::new();
    HOME.get_or_init(|| {
        let var = if cfg!(windows) { "USERPROFILE" } else { "HOME" };
        std::env::var_os(var).map(PathBuf::from).and_then(|p| canonical(&p).ok())
    })
    .as_ref()
}

fn denied_error(raw: &Path, access: Access) -> String {
    let mode = if access == Access::Write { "write" } else { "read" };
    format!("{DENIED_PREFIX}|{mode}|{}", raw.to_string_lossy())
}

/// Origine normalisée `scheme://hôte[:port]` d'une URL http(s) sans identifiants.
pub fn normalize_origin(raw: &str) -> Option<String> {
    let url = tauri::Url::parse(raw.trim()).ok()?;
    if !matches!(url.scheme(), "http" | "https") || !url.username().is_empty() || url.password().is_some() {
        return None;
    }
    let host = url.host_str()?.to_ascii_lowercase();
    if host.is_empty() {
        return None;
    }
    let origin = match url.port() {
        Some(port) => format!("{}://{}:{}", url.scheme(), host, port),
        None => format!("{}://{}", url.scheme(), host),
    };
    Some(origin)
}

/// la clé API Immich ne part qu'en HTTPS, ou en HTTP vers un serveur du réseau
/// local (localhost, `.local`, `.lan`, `.home.arpa`, nom sans point, IP privée, de bouclage ou
/// lien-local). Même règle que `immichKeyTransportOk` dans `src/services/immich-sync.js`.
pub fn immich_key_transport_ok(base_url: &str) -> bool {
    let Ok(url) = tauri::Url::parse(base_url.trim()) else { return false };
    match url.scheme() {
        "https" => return true,
        "http" => {}
        _ => return false,
    }
    let Some(host) = url.host_str() else { return false };
    let host = host.trim_start_matches('[').trim_end_matches(']');
    match host.parse::<std::net::IpAddr>() {
        Ok(std::net::IpAddr::V4(ip)) => ip.is_private() || ip.is_loopback() || ip.is_link_local(),
        Ok(std::net::IpAddr::V6(ip)) => {
            let first = ip.segments()[0];
            ip.is_loopback() || (first & 0xfe00) == 0xfc00 || (first & 0xffc0) == 0xfe80
        }
        Err(_) => {
            let d = host.trim_end_matches('.').to_ascii_lowercase();
            !d.is_empty() && (!d.contains('.') || [".localhost", ".local", ".lan", ".home.arpa"].iter().any(|s| d.ends_with(s)) || d == "localhost")
        }
    }
}

// ---------------------------------------------------------------------------
// État Tauri
// ---------------------------------------------------------------------------

fn compute_denied<R: Runtime>(app: &AppHandle<R>) -> Vec<DeniedDir> {
    let mut list: Vec<(PathBuf, bool)> = Vec::new();
    if let Ok(cfg) = app.path().app_config_dir() {
        list.push((cfg, false));
    }
    if let Ok(data) = app.path().app_data_dir() {
        list.push((data, false));
    }
    if let Ok(local) = app.path().app_local_data_dir() {
        list.push((local, true));
    }
    if let Some(home) = home_dir() {
        for d in [".ssh", ".gnupg", ".aws", ".azure", ".kube", ".docker", ".config/gcloud"] {
            list.push((home.join(d), false));
        }
        #[cfg(target_os = "macos")]
        {
            list.push((home.join("Library/LaunchAgents"), true));
            list.push((home.join("Library/Keychains"), false));
        }
        #[cfg(target_os = "linux")]
        {
            list.push((home.join(".config/autostart"), true));
            list.push((home.join(".config/systemd"), true));
            list.push((home.join(".local/share/applications"), true));
        }
    }
    #[cfg(target_os = "windows")]
    {
        if let Some(appdata) = std::env::var_os("APPDATA") {
            let appdata = PathBuf::from(appdata);
            list.push((appdata.join(r"Microsoft\Windows\Start Menu"), true));
            list.push((appdata.join(r"Microsoft\Credentials"), false));
            list.push((appdata.join(r"Microsoft\Protect"), false));
        }
        if let Some(pd) = std::env::var_os("ProgramData") {
            list.push((PathBuf::from(pd).join(r"Microsoft\Windows\Start Menu"), true));
        }
        for var in ["windir", "ProgramFiles", "ProgramFiles(x86)", "ProgramW6432"] {
            if let Some(v) = std::env::var_os(var) {
                list.push((PathBuf::from(v), true));
            }
        }
    }
    #[cfg(target_os = "macos")]
    {
        for d in ["/Library/LaunchAgents", "/Library/LaunchDaemons", "/Applications", "/System", "/usr", "/etc", "/private/etc"] {
            list.push((PathBuf::from(d), true));
        }
    }
    #[cfg(target_os = "linux")]
    {
        for d in ["/etc", "/usr", "/bin", "/sbin", "/lib", "/boot"] {
            list.push((PathBuf::from(d), true));
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            list.push((dir.to_path_buf(), true));
        }
    }
    let mut out = Vec::new();
    for (p, write_only) in list {
        // Forme canonique si le dossier existe, sinon telle quelle (il peut être créé plus tard).
        let resolved = resolve(&p).unwrap_or(p);
        out.push(DeniedDir { path: resolved, write_only });
    }
    out
}

impl AllowedRoots {
    fn load<R: Runtime>(app: &AppHandle<R>) -> Self {
        let file = app.path().app_config_dir().ok().map(|d| d.join(ROOTS_FILE));
        let (persisted, legacy_key) = file
            .as_ref()
            .and_then(|f| fs::read(f).ok())
            .and_then(|b| parse_persisted(&b))
            .unwrap_or_default();
        let mut persisted = persisted;
        let purged = purge_implicit_grants(&mut persisted.roots);
        let roots = Self {
            inner: Mutex::new(Inner { persisted, ..Default::default() }),
            file,
            denied: compute_denied(app),
            prompt: Mutex::new(()),
        };
        if purged {
            let inner = roots.inner.lock().unwrap();
            roots.save(&inner);
        }
        // Ancienne clé en clair : déplacée dans le trousseau s'il ne l'a pas déjà, gardée en
        // mémoire pour cette session, puis le fichier est réécrit sans elle.
        if let Some(key) = legacy_key {
            let key = key.trim().to_string();
            if !key.is_empty() {
                if matches!(crate::secret_store::read("immich-api-key"), Ok(None)) {
                    if let Err(e) = crate::secret_store::write("immich-api-key", &key) {
                        eprintln!("[roots] clé Immich non déplacée dans le trousseau : {e}");
                    }
                }
            }
            let mut inner = roots.inner.lock().unwrap();
            inner.immich_key = Some(key).filter(|k| !k.is_empty());
            roots.save(&inner);
        }
        roots
    }

    fn save(&self, inner: &Inner) {
        let Some(file) = &self.file else { return };
        let Ok(json) = serde_json::to_vec_pretty(&inner.persisted) else { return };
        if let Some(dir) = file.parent() {
            let _ = fs::create_dir_all(dir);
        }
        let tmp = file.with_extension("json.tmp");
        if fs::write(&tmp, json).is_ok() && fs::rename(&tmp, file).is_err() {
            let _ = fs::remove_file(&tmp);
        }
    }

    pub fn evaluate(&self, raw: &Path, access: Access) -> Verdict {
        // Chemin UNC : refusé sans accès disque, sauf sous un partage déjà choisi nativement.
        let text = raw.to_string_lossy();
        let resolved = if is_unc_text(&text) {
            let known = {
                let inner = self.inner.lock().unwrap();
                unc_under_roots(&text, &[&inner.persisted.roots, &inner.session])
            };
            if !known {
                return Verdict::Forbidden("chemin réseau (UNC) hors des partages choisis".into());
            }
            resolve_trusted(raw)
        } else {
            resolve(raw)
        };
        // Résolution (accès disque) hors du verrou, puis décision sans copier la liste des racines.
        let target = match resolved {
            Ok(t) => t,
            Err(e) => return Verdict::Forbidden(e),
        };
        let inner = self.inner.lock().unwrap();
        judge(&[&inner.persisted.roots, &inner.session], &self.denied, target, access)
    }

    /// Contrôle utilisé par les commandes : renvoie le chemin résolu, ou une erreur lisible par le frontend.
    pub fn check(&self, raw: &str, access: Access) -> Result<PathBuf, String> {
        let p = Path::new(raw);
        match self.evaluate(p, access) {
            Verdict::Allowed(t) => Ok(t),
            Verdict::Denied(_) => Err(denied_error(p, access)),
            Verdict::Forbidden(why) => Err(format!("{FORBIDDEN_PREFIX}|{why}|{raw}")),
        }
    }

    pub fn is_allowed(&self, raw: &Path, access: Access) -> bool {
        matches!(self.evaluate(raw, access), Verdict::Allowed(_))
    }

    /// Vrai si le chemin déjà résolu est sous une carte DCIM détectée pendant cette session.
    pub fn in_dcim_session(&self, resolved: &Path) -> bool {
        let inner = self.inner.lock().unwrap();
        inner.session.iter().any(|r| r.dir && r.origin == "dcim" && resolved.starts_with(&r.path))
    }

    /// Ajoute une racine (dossier ou fichier). Ignore silencieusement un chemin interdit.
    fn add<R: Runtime>(&self, app: &AppHandle<R>, path: &Path, dir: bool, write: bool, origin: &str, persist: bool) -> Option<PathBuf> {
        // Appelants de confiance seulement : source native, dossier trouvé par Rust, ou chemin déjà
        // passé par `evaluate` (un lecteur mappé y devient `\\serveur\partage\…`).
        let resolved = resolve_trusted(path).ok()?;
        if under_denied(&resolved, &self.denied, Access::Read) {
            return None;
        }
        let entry = RootEntry { path: resolved.clone(), dir, write, origin: origin.to_string() };
        {
            let mut inner = self.inner.lock().unwrap();
            let list = if persist { &mut inner.persisted.roots } else { &mut inner.session };
            if let Some(existing) = list.iter_mut().find(|r| r.path == entry.path && r.dir == entry.dir) {
                existing.write |= entry.write;
            } else {
                list.push(entry);
                if persist {
                    let files = list.iter().filter(|r| !r.dir).count();
                    if files > MAX_FILE_ENTRIES {
                        if let Some(pos) = list.iter().position(|r| !r.dir) {
                            list.remove(pos);
                        }
                    }
                }
            }
            if persist {
                self.save(&inner);
            }
        }
        allow_in_asset_scope(app, &resolved, dir);
        Some(resolved)
    }

    pub fn grant_dir<R: Runtime>(&self, app: &AppHandle<R>, path: &Path, write: bool, origin: &str) -> Option<PathBuf> {
        self.add(app, path, true, write, origin, true)
    }

    pub fn grant_file<R: Runtime>(&self, app: &AppHandle<R>, path: &Path, write: bool, origin: &str) -> Option<PathBuf> {
        self.add(app, path, false, write, origin, true)
    }

    pub fn grant_session_dir<R: Runtime>(&self, app: &AppHandle<R>, path: &Path, write: bool, origin: &str) -> Option<PathBuf> {
        self.add(app, path, true, write, origin, false)
    }

    pub fn grant_session_file<R: Runtime>(&self, app: &AppHandle<R>, path: &Path, write: bool, origin: &str) -> Option<PathBuf> {
        self.add(app, path, false, write, origin, false)
    }

    /// Fichier ou dossier transmis par le système au lancement (`open_files.rs`). 
    /// Un fichier reste accordé comme avant (association de fichiers) ; un dossier ne l'est
    /// plus que pour la session, car n'importe quel processus du compte peut lancer l'app avec un
    /// argument. Au lancement suivant, le dossier repasse par une confirmation.
    pub fn grant_open_with<R: Runtime>(&self, app: &AppHandle<R>, path: &Path) -> Option<PathBuf> {
        if path.is_dir() {
            self.grant_session_dir(app, path, true, "open-with")
        } else {
            self.grant_file(app, path, true, "open-with")
        }
    }

    /// Accorde un chemin venu d'une source native (dialogue, association, glisser-déposer).
    pub fn grant_native<R: Runtime>(&self, app: &AppHandle<R>, path: &Path, origin: &str) -> Option<PathBuf> {
        if path.is_dir() {
            self.grant_dir(app, path, true, origin)
        } else {
            self.grant_file(app, path, true, origin)
        }
    }

    /// Après un renommage autorisé, l'entrée « fichier » suit le fichier.
    pub fn follow_rename<R: Runtime>(&self, app: &AppHandle<R>, old: &Path, new: &Path) {
        let old_resolved = resolve_trusted(old).ok();
        let had_file_entry = {
            let inner = self.inner.lock().unwrap();
            old_resolved
                .as_ref()
                .map(|o| inner.persisted.roots.iter().any(|r| !r.dir && &r.path == o))
                .unwrap_or(false)
        };
        if had_file_entry && !self.is_allowed(new, Access::Write) {
            self.grant_file(app, new, true, "rename");
        }
    }

    pub fn set_dropped(&self, paths: Vec<String>) {
        self.inner.lock().unwrap().dropped = paths;
    }

    pub fn take_dropped(&self) -> Vec<String> {
        std::mem::take(&mut self.inner.lock().unwrap().dropped)
    }

    /// Adresse du serveur Immich, si elle est configurée.
    /// Origine normalisée du serveur Immich : un `?`, un `#` ou un chemin dans l'adresse saisie
    /// ne déplacent plus la requête réellement faite ; les anciennes valeurs brutes sont normalisées ici.
    pub fn immich_base_url(&self) -> Option<String> {
        self.inner.lock().unwrap().persisted.immich.as_ref().and_then(|s| normalize_origin(&s.base_url))
    }

    fn immich_session_key(&self) -> Option<String> {
        self.inner.lock().unwrap().immich_key.clone()
    }

    fn origin_known(&self, origin: &str) -> bool {
        builtin_origin(origin, cfg!(debug_assertions)) || self.inner.lock().unwrap().persisted.origins.iter().any(|o| o == origin)
    }

    fn add_origin<R: Runtime>(&self, app: &AppHandle<R>, origin: &str) -> Result<(), String> {
        {
            let mut inner = self.inner.lock().unwrap();
            if !inner.persisted.origins.iter().any(|o| o == origin) {
                inner.persisted.origins.push(origin.to_string());
                self.save(&inner);
            }
        }
        register_http_origin(app, origin)
    }
}

fn allow_in_asset_scope<R: Runtime>(app: &AppHandle<R>, path: &Path, dir: bool) {
    let scope = app.asset_protocol_scope();
    let _ = if dir { scope.allow_directory(path, true) } else { scope.allow_file(path) };
}

/// Ajoute à l'exécution une capability HTTP pour une origine confirmée par l'utilisateur.
fn register_http_origin<R: Runtime>(app: &AppHandle<R>, origin: &str) -> Result<(), String> {
    let id: String = origin
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect();
    let capability = tauri::ipc::CapabilityBuilder::new(format!("runtime-http-{id}"))
        .window("main")
        .permission_scoped(
            "http:default",
            vec![serde_json::json!({ "url": format!("{origin}/*") })],
            Vec::<serde_json::Value>::new(),
        );
    app.add_capability(capability).map_err(|e| e.to_string())
}

// ---------------------------------------------------------------------------
// Initialisation et reprise du catalogue
// ---------------------------------------------------------------------------

pub fn setup<R: Runtime>(app: &AppHandle<R>) {
    let roots = AllowedRoots::load(app);

    // Le dossier de configuration (base, liste des racines) n'est jamais servi par l'asset protocol.
    let scope = app.asset_protocol_scope();
    for d in roots.denied.iter().filter(|d| !d.write_only) {
        let _ = scope.forbid_directory(&d.path, true);
    }

    app.manage(roots);
    let roots = app.state::<AllowedRoots>();

    // Racines propres à l'application, recalculées à chaque lancement.
    // Pas de création ici : `resolve` sait traiter un dossier qui n'existe pas encore,
    // et chaque commande crée le sien au moment d'écrire.
    for (dir, write) in app_owned_dirs(app) {
        roots.grant_session_dir(app, &dir, write, "app");
    }

    let needs_migration = !roots.inner.lock().unwrap().persisted.catalog_migrated;
    if needs_migration {
        migrate_catalog(app, &roots);
    }

    // Racines persistées : asset protocol et origines HTTP.
    let (persisted_roots, origins) = {
        let inner = roots.inner.lock().unwrap();
        (inner.persisted.roots.clone(), inner.persisted.origins.clone())
    };
    for r in persisted_roots {
        allow_in_asset_scope(app, &r.path, r.dir);
    }
    for origin in origins {
        if let Err(e) = register_http_origin(app, &origin) {
            eprintln!("[roots] origine {origin} non enregistrée : {e}");
        }
    }
    // Le kaona-api local n'est joignable sans confirmation que dans un build de développement.
    if cfg!(debug_assertions) {
        for origin in DEV_ORIGINS {
            if let Err(e) = register_http_origin(app, origin) {
                eprintln!("[roots] origine de développement {origin} non enregistrée : {e}");
            }
        }
    }
}

fn app_owned_dirs<R: Runtime>(app: &AppHandle<R>) -> Vec<(PathBuf, bool)> {
    let mut out = Vec::new();
    out.push((crate::files::default_export_dir(app), true));
    out.push((crate::files::default_library_dir(app), true));
    out.push((crate::files::kaona_shared_looks_dir(app), true));
    out.push((crate::cr3_lrcat::shared_kaona_create_imports_dir(), true));
    if let Ok(cache) = app.path().app_cache_dir() {
        out.push((cache.join("previews"), false));
    }
    out
}

/// Reprise unique : les dossiers déjà présents au catalogue (et les réglages Immich / Kaona ID)
/// sont repris tels quels au premier lancement. Une base falsifiée avant cette version l'aurait été
/// par un script qui avait alors déjà tout l'accès disque : la reprise n'élargit pas l'exposition.
fn migrate_catalog<R: Runtime>(app: &AppHandle<R>, roots: &AllowedRoots) {
    let db = app.path().app_config_dir().ok().map(|d| d.join("kaona-darkroom.db"));
    let snapshot = db
        .filter(|p| p.exists())
        .and_then(|p| tauri::async_runtime::block_on(read_catalog_snapshot(&p)).ok())
        .unwrap_or_default();

    for folder in &snapshot.folders {
        let p = Path::new(folder);
        if p.is_absolute() && p.is_dir() {
            roots.grant_dir(app, p, true, "catalog-migration");
        }
    }
    for origin in snapshot.origins.iter().filter_map(|u| normalize_origin(u)) {
        if !builtin_origin(&origin, cfg!(debug_assertions)) {
            let mut inner = roots.inner.lock().unwrap();
            if !inner.persisted.origins.contains(&origin) {
                inner.persisted.origins.push(origin);
            }
        }
    }
    let mut inner = roots.inner.lock().unwrap();
    if inner.persisted.immich.is_none() {
        if let Some(creds) = snapshot.immich.filter(|c| normalize_origin(&c.base_url).is_some()) {
            // Adresse seule sur disque ; la clé reste dans le trousseau.
            inner.persisted.immich = Some(ImmichServer { base_url: creds.base_url, legacy_api_key: None });
            inner.immich_key = Some(creds.api_key).filter(|k| !k.is_empty());
        }
    }
    inner.persisted.catalog_migrated = true;
    inner.persisted.version = 1;
    roots.save(&inner);
}

#[derive(Default)]
struct CatalogSnapshot {
    folders: Vec<String>,
    origins: Vec<String>,
    immich: Option<ImmichCredentials>,
}

async fn read_catalog_snapshot(path: &Path) -> Result<CatalogSnapshot, sqlx::Error> {
    use sqlx::{sqlite::SqliteConnectOptions, ConnectOptions, Row};
    let mut conn = SqliteConnectOptions::new().filename(path).read_only(true).connect().await?;
    let mut snap = CatalogSnapshot::default();

    for sql in ["select path from folders", "select distinct folder from photos"] {
        if let Ok(rows) = sqlx::query(sql).fetch_all(&mut conn).await {
            for row in rows {
                if let Ok(Some(v)) = row.try_get::<Option<String>, _>(0) {
                    if !snap.folders.contains(&v) {
                        snap.folders.push(v);
                    }
                }
            }
        }
    }

    let setting = |key: &'static str| {
        sqlx::query("select value from settings where key = ?").bind(key)
    };
    let get = |v: Option<String>| v.and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok());

    let watched = setting("kaona:watched_folders").fetch_optional(&mut conn).await.ok().flatten();
    if let Some(serde_json::Value::Array(list)) = get(watched.and_then(|r| r.try_get(0).ok())) {
        snap.folders.extend(list.into_iter().filter_map(|v| v.as_str().map(String::from)));
    }
    let base = setting("kaona:base_url").fetch_optional(&mut conn).await.ok().flatten();
    if let Some(serde_json::Value::String(u)) = get(base.and_then(|r| r.try_get(0).ok())) {
        snap.origins.push(u);
    }
    let immich = setting("kaona:immich_config").fetch_optional(&mut conn).await.ok().flatten();
    if let Some(cfg) = get(immich.and_then(|r| r.try_get(0).ok())) {
        if let Some(nc) = cfg.get("nextcloudLocalPath").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) {
            snap.folders.push(nc.to_string());
        }
        let url = cfg.get("immichUrl").and_then(|v| v.as_str()).unwrap_or("").trim().trim_end_matches('/').to_string();
        if !url.is_empty() {
            snap.origins.push(url.clone());
            snap.immich = Some(ImmichCredentials {
                base_url: url,
                // Clé dans le trousseau ; une ancienne config peut encore l'avoir en clair.
                api_key: crate::secret_store::read("immich-api-key")
                    .ok()
                    .flatten()
                    .unwrap_or_else(|| cfg.get("apiKey").and_then(|v| v.as_str()).unwrap_or("").to_string())
                    .trim()
                    .to_string(),
            });
        }
    }
    let _ = sqlx::Connection::close(conn).await;
    Ok(snap)
}

// ---------------------------------------------------------------------------
// Confirmations natives
// ---------------------------------------------------------------------------

fn confirm<R: Runtime>(app: &AppHandle<R>, title: &str, message: String) -> bool {
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
    let mut dialog = app
        .dialog()
        .message(message)
        .title(title)
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom("Autoriser".into(), "Refuser".into()));
    if let Some(win) = app.get_webview_window("main") {
        dialog = dialog.parent(&win);
    }
    dialog.blocking_show()
}

/// Demande à l'utilisateur, par une boîte native, l'accès à un dossier que le frontend a nommé
/// (chemin tapé, dossier détecté, élément du catalogue hors des racines).
/// Texte de la confirmation d'accès : il dit si l'on demande la lecture seule ou l'écriture.
pub fn path_access_prompt(dir: &Path, write: bool) -> String {
    let what = if write { "lire et modifier les fichiers de ce dossier" } else { "lire les fichiers de ce dossier (sans les modifier)" };
    format!(
        "Kaona Frame demande à {what} :\n\n{}\n\nAutorisez seulement si vous venez de le choisir ou de le taper vous-même.",
        dir.display()
    )
}

/// Texte de la confirmation réseau. quand une clé d'API part avec la
/// requête, le texte le dit, et dit si elle partira en clair (HTTP).
pub fn network_origin_prompt(origin: &str, sends_key: bool) -> String {
    let mut text = format!(
        "Kaona Frame demande à communiquer avec ce serveur :\n\n{origin}\n\nAutorisez seulement s'il s'agit de votre serveur Immich ou d'un serveur Kaona que vous avez configuré."
    );
    if sends_key {
        text.push_str("\n\nVotre clé d'API Immich sera envoyée à ce serveur.");
        if origin.starts_with("http://") {
            text.push_str(" La connexion n'est pas chiffrée (HTTP) : n'autorisez que sur votre réseau local.");
        }
    }
    text
}

#[tauri::command]
pub async fn request_path_access<R: Runtime>(app: AppHandle<R>, path: String, write: bool) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let roots = app.state::<AllowedRoots>();
        let _guard = roots.prompt.lock().unwrap();
        let access = if write { Access::Write } else { Access::Read };
        let raw = PathBuf::from(&path);
        let target = match roots.evaluate(&raw, access) {
            Verdict::Allowed(_) => return Ok(true),
            Verdict::Forbidden(_) => return Ok(false),
            Verdict::Denied(t) => t,
        };
        // Un fichier : on demande son dossier (sidecars, renommage) ; un dossier, même inexistant : lui-même.
        let grant = if target.is_file() {
            target.parent().map(Path::to_path_buf).unwrap_or(target)
        } else {
            target
        };
        if under_denied(&grant, &roots.denied, Access::Read) {
            return Ok(false);
        }
        if roots.inner.lock().unwrap().refused_paths.contains(&grant) {
            return Ok(false);
        }
        let ok = confirm(&app, "Accès à un dossier", path_access_prompt(&grant, write));
        if ok {
            // seulement le mode demandé. Une lecture n'ouvre plus l'écriture ;
            // une écriture plus tard redemandera, avec un texte qui le dit.
            roots.grant_dir(&app, &grant, write, "user-confirmed");
        } else {
            roots.inner.lock().unwrap().refused_paths.insert(grant);
        }
        Ok(ok)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Autorise une origine réseau (serveur Immich, URL Kaona ID personnalisée) après confirmation native.
#[tauri::command]
pub async fn authorize_network_origin<R: Runtime>(app: AppHandle<R>, url: String, sends_key: Option<bool>) -> Result<bool, String> {
    let sends_key = sends_key.unwrap_or(false);
    let Some(origin) = normalize_origin(&url) else {
        return Ok(false);
    };
    tauri::async_runtime::spawn_blocking(move || {
        let roots = app.state::<AllowedRoots>();
        if roots.origin_known(&origin) {
            return Ok(true);
        }
        let _guard = roots.prompt.lock().unwrap();
        if roots.origin_known(&origin) {
            return Ok(true);
        }
        if roots.inner.lock().unwrap().refused_origins.contains(&origin) {
            return Ok(false);
        }
        let ok = confirm(&app, "Connexion à un serveur", network_origin_prompt(&origin, sends_key));
        if ok {
            roots.add_origin(&app, &origin)?;
        } else {
            roots.inner.lock().unwrap().refused_origins.insert(origin);
        }
        Ok(ok)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Ce que devient la clé Immich quand l'adresse est enregistrée.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ImmichKeyUpdate {
    /// Nouvelle clé saisie.
    Set(String),
    /// Champ laissé vide, même serveur : la clé enregistrée reste.
    Keep,
    /// Champ vide et autre serveur : l'ancienne clé n'est jamais envoyée au nouveau.
    Forget,
}

pub fn immich_key_update(prev_origin: Option<&str>, new_origin: &str, typed_key: &str) -> ImmichKeyUpdate {
    let typed = typed_key.trim();
    if !typed.is_empty() {
        ImmichKeyUpdate::Set(typed.to_string())
    } else if prev_origin == Some(new_origin) {
        ImmichKeyUpdate::Keep
    } else {
        ImmichKeyUpdate::Forget
    }
}

/// État de la configuration Immich renvoyé à l'interface, sans jamais la clé elle-même.
#[derive(Clone, Debug, Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ImmichCredentialStatus {
    pub ok: bool,
    /// Une adresse de serveur est enregistrée.
    pub configured: bool,
    /// Une clé est disponible (trousseau ou mémoire de la session).
    pub has_key: bool,
    /// La clé est dans le trousseau. Faux avec `has_key` : trousseau indisponible, la clé ne vit
    /// que jusqu'à la fermeture, sauf si l'interface garde son repli.
    pub key_persisted: bool,
}

async fn keychain_immich_key() -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(|| crate::secret_store::read("immich-api-key"))
        .await
        .unwrap_or_else(|e| Err(e.to_string()))
}

fn immich_status_from(configured: bool, keychain: &Result<Option<String>, String>, session: &Option<String>) -> ImmichCredentialStatus {
    let key_persisted = matches!(keychain, Ok(Some(k)) if !k.trim().is_empty());
    ImmichCredentialStatus {
        ok: true,
        configured,
        has_key: key_persisted || session.as_deref().is_some_and(|k| !k.trim().is_empty()),
        key_persisted,
    }
}

/// Enregistre l'adresse du serveur Immich (origine confirmée au besoin) et, désormais,
/// la clé elle-même : Rust la range dans le trousseau et l'interface ne la relit jamais.
/// Seule l'adresse est écrite sur disque ; la clé n'est gardée en mémoire que comme repli quand le
/// trousseau est indisponible.
#[tauri::command]
pub async fn set_immich_credentials<R: Runtime>(app: AppHandle<R>, url: String, api_key: String) -> Result<ImmichCredentialStatus, String> {
    let Some(origin) = normalize_origin(url.trim()) else {
        return Ok(ImmichCredentialStatus::default());
    };
    let prev = app.state::<AllowedRoots>().immich_base_url();
    let update = immich_key_update(prev.as_deref(), &origin, &api_key);
    let sends_key = match &update {
        ImmichKeyUpdate::Set(_) => true,
        ImmichKeyUpdate::Keep => true,
        ImmichKeyUpdate::Forget => false,
    };
    if !authorize_network_origin(app.clone(), origin.clone(), Some(sends_key)).await? {
        return Ok(ImmichCredentialStatus::default());
    }
    match &update {
        ImmichKeyUpdate::Set(key) => {
            let key = key.clone();
            let stored = tauri::async_runtime::spawn_blocking(move || crate::secret_store::write("immich-api-key", &key))
                .await
                .unwrap_or_else(|e| Err(e.to_string()));
            if let Err(e) = stored {
                eprintln!("[roots] clé Immich gardée en mémoire seulement : {e}");
            }
        }
        ImmichKeyUpdate::Forget => {
            let _ = tauri::async_runtime::spawn_blocking(|| crate::secret_store::delete("immich-api-key")).await;
        }
        ImmichKeyUpdate::Keep => {}
    }
    let roots = app.state::<AllowedRoots>();
    {
        let mut inner = roots.inner.lock().unwrap();
        inner.persisted.immich = Some(ImmichServer { base_url: origin, legacy_api_key: None });
        match update {
            ImmichKeyUpdate::Set(key) => inner.immich_key = Some(key),
            ImmichKeyUpdate::Forget => inner.immich_key = None,
            ImmichKeyUpdate::Keep => {}
        }
        roots.save(&inner);
    }
    let keychain = keychain_immich_key().await;
    Ok(immich_status_from(true, &keychain, &roots.immich_session_key()))
}

/// État de la configuration Immich (adresse, présence d'une clé), sans la clé.
#[tauri::command]
pub async fn immich_credentials_status<R: Runtime>(app: AppHandle<R>) -> Result<ImmichCredentialStatus, String> {
    let roots = app.state::<AllowedRoots>();
    let configured = roots.immich_base_url().is_some();
    let keychain = keychain_immich_key().await;
    Ok(immich_status_from(configured, &keychain, &roots.immich_session_key()))
}

/// Oublie le serveur Immich (adresse vidée dans l'interface) et sa clé, trousseau compris : le
/// protocole `immich:` et `immich_api` cessent aussitôt d'interroger l'ancien serveur.
#[tauri::command]
pub async fn clear_immich_credentials<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    {
        let roots = app.state::<AllowedRoots>();
        let mut inner = roots.inner.lock().unwrap();
        inner.persisted.immich = None;
        inner.immich_key = None;
        roots.save(&inner);
    }
    tauri::async_runtime::spawn_blocking(|| crate::secret_store::delete("immich-api-key"))
        .await
        .map_err(|e| e.to_string())?
}

/// Appels à l'API Immich faits par Rust : la clé ne passe plus par la webview. Seuls les
/// chemins dont l'interface a besoin sont acceptés (ping, albums, recherche par métadonnées).
pub fn immich_api_path_ok(method: &str, path: &str) -> bool {
    let id_ok = |id: &str| !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-');
    match method {
        "GET" => match path {
            "/api/server/ping" | "/api/server-info/ping" | "/api/albums" => true,
            _ => path.strip_prefix("/api/albums/").is_some_and(id_ok),
        },
        "POST" => path == "/api/search/metadata",
        _ => false,
    }
}

/// Réponse JSON d'Immich au plus (listes d'albums, recherche plafonnée à quelques dizaines d'assets).
pub const IMMICH_API_MAX_BYTES: usize = 32 * 1024 * 1024;
/// Corps de requête au plus (recherche par métadonnées).
pub const IMMICH_API_MAX_BODY: usize = 16 * 1024;

#[tauri::command]
pub async fn immich_api<R: Runtime>(
    app: AppHandle<R>,
    method: String,
    path: String,
    body: Option<serde_json::Value>,
) -> Result<serde_json::Value, String> {
    let method = method.to_ascii_uppercase();
    if !immich_api_path_ok(&method, &path) {
        return Err(format!("Appel Immich refusé : {method} {path}"));
    }
    let body = match body {
        Some(v) if method == "POST" => {
            let bytes = serde_json::to_vec(&v).map_err(|e| e.to_string())?;
            if bytes.len() > IMMICH_API_MAX_BODY {
                return Err("Requête Immich trop grande".into());
            }
            Some(bytes)
        }
        _ => None,
    };
    let roots = app.state::<AllowedRoots>();
    let Some(base_url) = roots.immich_base_url() else {
        return Err("URL du serveur Immich non configurée".into());
    };
    let api_key = pick_immich_key(keychain_immich_key().await, roots.immich_session_key());
    // Jamais la clé en clair vers un serveur public.
    if api_key.is_some() && !immich_key_transport_ok(&base_url) {
        return Err("Clé API Immich non envoyée : serveur public en HTTP. Utilisez une adresse HTTPS.".into());
    }
    let client = tauri_plugin_http::reqwest::Client::builder()
        .redirect(tauri_plugin_http::reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?;
    let url = format!("{base_url}{path}");
    let mut req = if method == "POST" { client.post(url) } else { client.get(url) };
    req = req.header("Accept", "application/json");
    if let Some(key) = api_key.as_deref() {
        req = req.header("x-api-key", key);
    }
    if let Some(bytes) = body {
        req = req.header("Content-Type", "application/json").body(bytes);
    }
    let mut resp = req.send().await.map_err(|_| "Serveur Immich injoignable".to_string())?;
    if !resp.status().is_success() {
        return Err(format!("Immich HTTP {} ({path})", resp.status().as_u16()));
    }
    if resp.content_length().is_some_and(|n| n as usize > IMMICH_API_MAX_BYTES) {
        return Err("Réponse Immich trop grande".into());
    }
    let mut out: Vec<u8> = Vec::new();
    while let Some(chunk) = resp.chunk().await.map_err(|_| "Réponse Immich interrompue".to_string())? {
        if out.len() + chunk.len() > IMMICH_API_MAX_BYTES {
            return Err("Réponse Immich trop grande".into());
        }
        out.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&out).map_err(|_| "Réponse Immich illisible".to_string())
}

// ---------------------------------------------------------------------------
// Dialogues natifs côté Rust
// ---------------------------------------------------------------------------

#[derive(Debug, Deserialize)]
pub struct DialogFilter {
    pub name: String,
    pub extensions: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PickOptions {
    /// `folder`, `folders`, `file`, `files` ou `save`.
    pub mode: String,
    pub title: Option<String>,
    #[serde(default)]
    pub filters: Vec<DialogFilter>,
    pub default_path: Option<String>,
}

/// Ouvre un dialogue natif ; chaque chemin choisi devient une racine autorisée avant d'être rendu.
#[tauri::command]
pub async fn pick_paths<R: Runtime>(app: AppHandle<R>, options: PickOptions) -> Result<Vec<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    tauri::async_runtime::spawn_blocking(move || {
        let mut builder = app.dialog().file();
        if let Some(title) = options.title.as_deref() {
            builder = builder.set_title(title);
        }
        for f in &options.filters {
            let exts: Vec<&str> = f.extensions.iter().map(String::as_str).collect();
            builder = builder.add_filter(f.name.clone(), &exts);
        }
        if let Some(win) = app.get_webview_window("main") {
            builder = builder.set_parent(&win);
        }
        // Chemin proposé par le frontend : jamais de chemin réseau, que `is_dir` irait contacter.
        if let Some(def) = options.default_path.as_deref().filter(|s| !s.trim().is_empty() && !is_unc_text(s)) {
            let p = Path::new(def);
            match p.file_name() {
                Some(name) if p.extension().is_some() => {
                    builder = builder.set_file_name(name.to_string_lossy());
                    if let Some(parent) = p.parent().filter(|d| d.is_absolute() && d.is_dir()) {
                        builder = builder.set_directory(parent);
                    }
                }
                _ if p.is_absolute() && p.is_dir() => builder = builder.set_directory(p),
                _ => {}
            }
        }
        let picked: Vec<PathBuf> = match options.mode.as_str() {
            "folder" => builder.blocking_pick_folder().into_iter().collect(),
            "folders" => builder.blocking_pick_folders().unwrap_or_default(),
            "file" => builder.blocking_pick_file().into_iter().collect(),
            "files" => builder.blocking_pick_files().unwrap_or_default(),
            "save" => builder.blocking_save_file().into_iter().collect(),
            other => return Err(format!("mode de dialogue inconnu : {other}")),
        }
        .into_iter()
        .filter_map(|fp| fp.into_path().ok())
        .collect();

        let roots = app.state::<AllowedRoots>();
        let mut out = Vec::new();
        for p in picked {
            let granted = if options.mode == "save" {
                if is_executable_name(&p) {
                    return Err(format!("{FORBIDDEN_PREFIX}|type de fichier exécutable|{}", p.display()));
                }
                roots.grant_file(&app, &p, true, "dialog")
            } else {
                roots.grant_native(&app, &p, "dialog")
            };
            if granted.is_some() {
                out.push(p.to_string_lossy().into_owned());
            }
        }
        Ok(out)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Chemins du dernier glisser-déposer natif (accordés côté Rust au moment du dépôt).
#[tauri::command]
pub fn take_dropped_paths(roots: tauri::State<'_, AllowedRoots>) -> Vec<String> {
    roots.take_dropped()
}

pub fn on_window_event<R: Runtime>(window: &tauri::Window<R>, event: &tauri::WindowEvent) {
    if let tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) = event {
        if window.label() != "main" {
            return;
        }
        let app = window.app_handle();
        let roots = app.state::<AllowedRoots>();
        let mut granted = Vec::new();
        for p in paths {
            if roots.grant_native(app, p, "drop").is_some() {
                granted.push(p.to_string_lossy().into_owned());
            }
        }
        roots.set_dropped(granted);
    }
}

// ---------------------------------------------------------------------------
// Protocole `immich:` (aperçus servis par Rust, clé API jamais dans une URL)
// ---------------------------------------------------------------------------

/// les versions précédentes persistaient en écriture, sans geste de
/// l'utilisateur, les PSD récents du Bureau et des Documents, et les dossiers passés en argument.
/// Ces entrées sont retirées au chargement : les PSD récents sont accordés pour la session à chaque
/// liste, les dossiers repassent par une confirmation. Renvoie vrai si le fichier doit être réécrit.
pub fn purge_implicit_grants(roots: &mut Vec<RootEntry>) -> bool {
    let before = roots.len();
    roots.retain(|r| !(r.origin == "recent-psd" || (r.origin == "open-with" && r.dir)));
    roots.len() != before
}

/// Lit `allowed-roots.json` et sort l'éventuelle clé Immich d'une version antérieure.
/// `Some(clé)` (même vide) signifie que le fichier doit être réécrit sans elle.
fn parse_persisted(bytes: &[u8]) -> Option<(Persisted, Option<String>)> {
    let mut persisted: Persisted = serde_json::from_slice(bytes).ok()?;
    let legacy = persisted.immich.as_mut().and_then(|s| s.legacy_api_key.take());
    Some((persisted, legacy))
}

/// Clé à présenter au serveur Immich : le trousseau d'abord, la mémoire de session à défaut.
fn pick_immich_key(keychain: Result<Option<String>, String>, session: Option<String>) -> Option<String> {
    match keychain {
        Ok(Some(k)) if !k.trim().is_empty() => Some(k.trim().to_string()),
        _ => session.filter(|k| !k.trim().is_empty()),
    }
}

fn immich_upstream_path(uri_path: &str) -> Option<String> {
    // `convertFileSrc` encode le chemin relatif d'un bloc : les `/` arrivent en `%2F`.
    // Aucun autre caractère encodé n'est accepté (l'identifiant est validé ensuite).
    let decoded = uri_path.replace("%2F", "/").replace("%2f", "/");
    if decoded.contains('%') {
        return None;
    }
    let mut parts = decoded.trim_start_matches('/').split('/');
    let kind = parts.next()?;
    let id = parts.next()?;
    if id.is_empty() || id.len() > 64 || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return None;
    }
    match kind {
        "thumbnail" => {
            let size = parts.next().unwrap_or("thumbnail");
            if !matches!(size, "thumbnail" | "preview" | "fullsize") || parts.next().is_some() {
                return None;
            }
            Some(format!("/api/assets/{id}/thumbnail?size={size}"))
        }
        "original" if parts.next().is_none() => Some(format!("/api/assets/{id}/original")),
        _ => None,
    }
}

/// Taille maximale d'une réponse Immich relayée : au-delà (vidéo de plusieurs Gio), refus
/// plutôt que de tout charger en mémoire.
pub const IMMICH_MAX_BYTES: u64 = 512 * 1024 * 1024;

/// Type renvoyé à la webview : seulement `image/*` ou `video/*` du serveur, jamais du HTML ni
/// du script ; sinon `application/octet-stream`, avec `nosniff`.
pub fn immich_content_type(upstream: Option<&str>) -> String {
    let t = upstream.unwrap_or("").split(';').next().unwrap_or("").trim().to_ascii_lowercase();
    let ok = t.split_once('/').is_some_and(|(top, sub)| {
        matches!(top, "image" | "video")
            && !sub.is_empty()
            && !sub.contains("svg")
            && sub.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'+' | b'-'))
    });
    if ok { t } else { "application/octet-stream".to_string() }
}

pub fn handle_immich_protocol<R: Runtime>(
    ctx: tauri::UriSchemeContext<'_, R>,
    request: tauri::http::Request<Vec<u8>>,
    responder: tauri::UriSchemeResponder,
) {
    let app = ctx.app_handle().clone();
    let path = request.uri().path().to_string();
    // Seule la fenêtre principale affiche la bibliothèque Immich, et seulement en lecture.
    let from_main = ctx.webview_label() == "main" && request.method() == tauri::http::Method::GET;
    tauri::async_runtime::spawn(async move {
        // Plus d'`Access-Control-Allow-Origin: *` (rien ne lit ces réponses en `fetch`).
        let reply = |status: u16, ctype: &str, body: Vec<u8>| {
            tauri::http::Response::builder()
                .status(status)
                .header("Content-Type", ctype)
                .header("X-Content-Type-Options", "nosniff")
                .header("Cross-Origin-Resource-Policy", "same-site")
                .header("Cache-Control", "private, max-age=3600")
                .body(body)
                .unwrap()
        };
        if !from_main {
            responder.respond(reply(403, "text/plain", Vec::new()));
            return;
        }
        let roots = app.state::<AllowedRoots>();
        let (Some(base_url), Some(upstream)) = (roots.immich_base_url(), immich_upstream_path(&path)) else {
            responder.respond(reply(404, "text/plain", Vec::new()));
            return;
        };
        // Clé relue dans le trousseau à chaque requête (jamais sur disque en clair) ; repli en mémoire.
        let keychain = tauri::async_runtime::spawn_blocking(|| crate::secret_store::read("immich-api-key"))
            .await
            .unwrap_or_else(|e| Err(e.to_string()));
        let api_key = pick_immich_key(keychain, roots.immich_session_key());
        let Ok(client) = tauri_plugin_http::reqwest::Client::builder()
            .redirect(tauri_plugin_http::reqwest::redirect::Policy::none())
            .build()
        else {
            responder.respond(reply(502, "text/plain", Vec::new()));
            return;
        };
        // Jamais la clé en clair vers un serveur public.
        if api_key.is_some() && !immich_key_transport_ok(&base_url) {
            responder.respond(reply(403, "text/plain", Vec::new()));
            return;
        }
        let mut req = client.get(format!("{base_url}{upstream}"));
        if let Some(key) = api_key.as_deref() {
            req = req.header("x-api-key", key);
        }
        match req.send().await {
            Ok(mut resp) if resp.status().is_success() => {
                let ctype = immich_content_type(resp.headers().get("content-type").and_then(|v| v.to_str().ok()));
                // Taille annoncée d'abord, puis comptée en lisant le flux (annonce absente ou fausse).
                if resp.content_length().is_some_and(|n| n > IMMICH_MAX_BYTES) {
                    responder.respond(reply(413, "text/plain", Vec::new()));
                    return;
                }
                let mut body: Vec<u8> = Vec::new();
                loop {
                    match resp.chunk().await {
                        Ok(Some(chunk)) => {
                            if body.len() as u64 + chunk.len() as u64 > IMMICH_MAX_BYTES {
                                responder.respond(reply(413, "text/plain", Vec::new()));
                                return;
                            }
                            body.extend_from_slice(&chunk);
                        }
                        Ok(None) => break,
                        Err(_) => {
                            responder.respond(reply(502, "text/plain", Vec::new()));
                            return;
                        }
                    }
                }
                responder.respond(reply(200, &ctype, body));
            }
            Ok(resp) => responder.respond(reply(resp.status().as_u16(), "text/plain", Vec::new())),
            Err(_) => responder.respond(reply(502, "text/plain", Vec::new())),
        }
    });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    struct TempTree(PathBuf);
    impl TempTree {
        fn new(tag: &str) -> Self {
            let nanos = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos();
            let p = std::env::temp_dir().join(format!("kaona-roots-{tag}-{}-{nanos}", std::process::id()));
            fs::create_dir_all(&p).unwrap();
            Self(canonical(&p).unwrap())
        }
    }
    impl Drop for TempTree {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn root(p: &Path, write: bool) -> RootEntry {
        RootEntry { path: p.to_path_buf(), dir: true, write, origin: "test".into() }
    }

    /// Lien vers un dossier : symlink si possible, sinon jonction NTFS (sans privilège).
    fn link_dir(target: &Path, link: &Path) -> bool {
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(target, link).is_ok()
        }
        #[cfg(windows)]
        {
            if std::os::windows::fs::symlink_dir(target, link).is_ok() {
                return true;
            }
            std::process::Command::new("cmd")
                .args(["/C", "mklink", "/J"])
                .arg(link)
                .arg(target)
                .output()
                .map(|o| o.status.success())
                .unwrap_or(false)
        }
    }

    #[test]
    fn path_inside_root_is_allowed_and_outside_is_denied() {
        let t = TempTree::new("basic");
        let photos = t.0.join("Photos");
        let other = t.0.join("Autre");
        fs::create_dir_all(&photos).unwrap();
        fs::create_dir_all(&other).unwrap();
        fs::write(photos.join("a.dng"), b"x").unwrap();
        fs::write(other.join("secret.txt"), b"x").unwrap();
        let roots = vec![root(&photos, true)];

        assert!(matches!(evaluate(&roots, &[], &photos.join("a.dng"), Access::Read), Verdict::Allowed(_)));
        assert!(matches!(evaluate(&roots, &[], &photos.join("nouveau.xmp"), Access::Write), Verdict::Allowed(_)));
        assert!(matches!(evaluate(&roots, &[], &other.join("secret.txt"), Access::Read), Verdict::Denied(_)));
        // Préfixe de chaîne trompeur : `Photos2` n'est pas sous `Photos`.
        let photos2 = t.0.join("Photos2");
        fs::create_dir_all(&photos2).unwrap();
        assert!(matches!(evaluate(&roots, &[], &photos2.join("b.dng"), Access::Read), Verdict::Denied(_)));
    }

    #[test]
    fn dot_dot_traversal_is_resolved_before_the_check() {
        let t = TempTree::new("dotdot");
        let photos = t.0.join("Photos");
        let other = t.0.join("Autre");
        fs::create_dir_all(&photos).unwrap();
        fs::create_dir_all(&other).unwrap();
        fs::write(other.join("secret.txt"), b"x").unwrap();
        let roots = vec![root(&photos, true)];

        let existing = photos.join("..").join("Autre").join("secret.txt");
        assert!(matches!(evaluate(&roots, &[], &existing, Access::Read), Verdict::Denied(_)));
        let missing = photos.join("..").join("Autre").join("nouveau.txt");
        assert!(matches!(evaluate(&roots, &[], &missing, Access::Write), Verdict::Denied(_)));
        // `..` dans la partie qui n'existe pas encore : refus net.
        let tricky = photos.join("inexistant").join("..").join("..").join("Autre").join("x.txt");
        assert!(matches!(evaluate(&roots, &[], &tricky, Access::Write), Verdict::Forbidden(_) | Verdict::Denied(_)));
        assert!(!matches!(evaluate(&roots, &[], &tricky, Access::Write), Verdict::Allowed(_)));
    }

    #[test]
    fn link_leaving_the_root_is_denied() {
        let t = TempTree::new("link");
        let photos = t.0.join("Photos");
        let outside = t.0.join("Dehors");
        fs::create_dir_all(&photos).unwrap();
        fs::create_dir_all(&outside).unwrap();
        fs::write(outside.join("secret.txt"), b"x").unwrap();
        let link = photos.join("raccourci");
        assert!(link_dir(&outside, &link), "impossible de créer un lien ou une jonction pour le test");
        let roots = vec![root(&photos, true)];

        assert!(matches!(evaluate(&roots, &[], &link.join("secret.txt"), Access::Read), Verdict::Denied(_)));
        assert!(matches!(evaluate(&roots, &[], &link.join("depot.txt"), Access::Write), Verdict::Denied(_)));
        let _ = fs::remove_dir(&link);
    }

    #[test]
    fn relative_device_and_stream_paths_are_forbidden() {
        let t = TempTree::new("forms");
        let roots = vec![root(&t.0, true)];
        assert!(matches!(evaluate(&roots, &[], Path::new("Photos/a.dng"), Access::Read), Verdict::Forbidden(_)));
        assert!(matches!(evaluate(&roots, &[], Path::new(""), Access::Read), Verdict::Forbidden(_)));
        #[cfg(windows)]
        {
            assert!(matches!(evaluate(&roots, &[], Path::new(r"\\.\PhysicalDrive0"), Access::Read), Verdict::Forbidden(_)));
            assert!(matches!(evaluate(&roots, &[], &t.0.join("photo.png:evil.exe"), Access::Write), Verdict::Forbidden(_)));
        }
    }

    #[test]
    fn executable_names_cannot_be_written_even_inside_a_root() {
        let t = TempTree::new("exe");
        let roots = vec![root(&t.0, true)];
        for name in ["setup.exe", "run.BAT", "x.ps1", "raccourci.lnk", "a.exe.", "a.exe  ", "lanceur.desktop", "s.sh"] {
            assert!(
                matches!(evaluate(&roots, &[], &t.0.join(name), Access::Write), Verdict::Forbidden(_)),
                "écriture acceptée à tort : {name}"
            );
        }
        for name in ["photo.dng", "photo.xmp", "doc.psd", "look.cube", "sans-extension"] {
            assert!(matches!(evaluate(&roots, &[], &t.0.join(name), Access::Write), Verdict::Allowed(_)), "{name}");
        }
        // Lecture d'un exécutable sous une racine : permise (c'est l'écriture qui est dangereuse).
        assert!(matches!(evaluate(&roots, &[], &t.0.join("setup.exe"), Access::Read), Verdict::Allowed(_)));
    }

    #[test]
    fn read_only_roots_and_denied_dirs() {
        let t = TempTree::new("ro");
        let card = t.0.join("DCIM");
        let startup = t.0.join("Startup");
        fs::create_dir_all(&card).unwrap();
        fs::create_dir_all(&startup).unwrap();
        let roots = vec![root(&card, false), root(&t.0, true)];
        let only_card = vec![root(&card, false)];
        assert!(matches!(evaluate(&only_card, &[], &card.join("a.dng"), Access::Read), Verdict::Allowed(_)));
        assert!(matches!(evaluate(&only_card, &[], &card.join("a.xmp"), Access::Write), Verdict::Denied(_)));

        let denied = vec![DeniedDir { path: startup.clone(), write_only: true }];
        assert!(matches!(evaluate(&roots, &denied, &startup.join("x.txt"), Access::Write), Verdict::Forbidden(_)));
        assert!(matches!(evaluate(&roots, &denied, &startup.join("x.txt"), Access::Read), Verdict::Allowed(_) | Verdict::Denied(_)));
        let config = vec![DeniedDir { path: t.0.clone(), write_only: false }];
        assert!(matches!(evaluate(&roots, &config, &card.join("a.dng"), Access::Read), Verdict::Forbidden(_)));
    }

    #[test]
    fn file_roots_cover_only_that_file() {
        let t = TempTree::new("file");
        let doc = t.0.join("affiche.psd");
        fs::write(&doc, b"8BPS").unwrap();
        fs::write(t.0.join("voisin.txt"), b"x").unwrap();
        let roots = vec![RootEntry { path: doc.clone(), dir: false, write: true, origin: "test".into() }];
        assert!(matches!(evaluate(&roots, &[], &doc, Access::Write), Verdict::Allowed(_)));
        assert!(matches!(evaluate(&roots, &[], &t.0.join("voisin.txt"), Access::Read), Verdict::Denied(_)));
    }

    #[test]
    fn origins_are_normalized() {
        assert_eq!(normalize_origin("https://Photos.Example.fr/api/"), Some("https://photos.example.fr".into()));
        assert_eq!(normalize_origin("http://nas.local:2283"), Some("http://nas.local:2283".into()));
        assert_eq!(normalize_origin("https://user:pw@evil.example"), None);
        assert_eq!(normalize_origin("file:///C:/x"), None);
        assert_eq!(normalize_origin("javascript:alert(1)"), None);
    }

    #[test]
    fn unc_paths_are_detected_from_the_raw_text() {
        for unc in [
            r"\\attaquant.invalid\partage\photo.dng",
            "//attaquant.invalid/partage/photo.dng",
            r"\/attaquant.invalid\partage",
            r"\\?\UNC\attaquant.invalid\partage\photo.dng",
            r"\\?\unc\attaquant.invalid\partage",
            "//?/UNC/attaquant.invalid/partage",
            r"\\attaquant.invalid@SSL\DavWWWRoot\x.dng",
            r"\\",
        ] {
            assert!(is_unc_text(unc), "non détecté : {unc}");
        }
        for local in [r"C:\Photos\a.dng", r"\\?\C:\Photos\a.dng", "/home/user/a.dng", r"X:\Exemple\a.dng", "", r"\x"] {
            assert!(!is_unc_text(local), "faux positif : {local}");
        }
    }

    #[test]
    fn unc_paths_are_forbidden_before_any_disk_access() {
        // Hôte `.invalid` : aucune résolution possible, et le refus doit précéder tout accès disque.
        let roots = vec![root(Path::new(r"C:\Photos"), true)];
        for unc in [
            r"\\attaquant.invalid\partage\photo.dng",
            "//attaquant.invalid/partage/photo.dng",
            r"\\?\UNC\attaquant.invalid\partage\photo.dng",
        ] {
            assert!(matches!(evaluate(&roots, &[], Path::new(unc), Access::Read), Verdict::Forbidden(_)), "{unc}");
            assert!(resolve(Path::new(unc)).is_err(), "{unc}");
        }
        assert!(matches!(evaluate(&roots, &[], Path::new(r"\\.\UNC\attaquant.invalid\x"), Access::Read), Verdict::Forbidden(_)));
    }

    #[test]
    fn unc_paths_are_matched_lexically_under_a_share_chosen_natively() {
        let share = RootEntry { path: PathBuf::from(r"\\serveur.invalid\Photos"), dir: true, write: true, origin: "dialog".into() };
        let parts: [&[RootEntry]; 1] = [std::slice::from_ref(&share)];
        assert!(unc_under_roots(r"\\serveur.invalid\Photos\2026\a.dng", &parts));
        assert!(unc_under_roots("//SERVEUR.invalid/photos/2026/a.dng", &parts));
        assert!(unc_under_roots(r"\\?\UNC\serveur.invalid\Photos\a.dng", &parts));
        // Autre serveur, autre partage, préfixe trompeur, remontée : refusés.
        assert!(!unc_under_roots(r"\\attaquant.invalid\Photos\a.dng", &parts));
        assert!(!unc_under_roots(r"\\serveur.invalid\Photos2\a.dng", &parts));
        assert!(!unc_under_roots(r"\\serveur.invalid\Photos\..\..\attaquant.invalid\x", &parts));
        assert!(!unc_under_roots(r"\\serveur.invalid\Photos\\a.dng", &parts));
        assert!(!unc_under_roots(r"\\serveur.invalid@SSL\Photos\a.dng", &parts));
        // Lecteur mappé (`Z:`) : sa forme canonique est `\\192.0.2.22\data`, adresse IP comprise.
        let nas = RootEntry { path: PathBuf::from(r"\\192.0.2.22\data"), dir: true, write: true, origin: "dialog".into() };
        let nas_parts: [&[RootEntry]; 1] = [std::slice::from_ref(&nas)];
        assert!(unc_under_roots(r"\\192.0.2.22\data\media\a.dng", &nas_parts));
        assert!(!unc_under_roots(r"\\192.0.2.23\data\media\a.dng", &nas_parts));
        // Un partage n'est jamais couvert par une racine locale.
        let local = RootEntry { path: PathBuf::from(r"C:\Photos"), dir: true, write: true, origin: "dialog".into() };
        assert!(!unc_under_roots(r"\\serveur.invalid\Photos\a.dng", &[std::slice::from_ref(&local)]));
    }

    #[test]
    fn immich_key_is_never_written_to_allowed_roots_json() {
        // Fichier écrit par une 2.4.0 : la clé en ressort pour être déplacée, puis disparaît.
        let old = br#"{"version":1,"catalog_migrated":true,"roots":[],"origins":["https://immich.invalid"],
            "immich":{"base_url":"https://immich.invalid","api_key":"CLE-DE-TEST"}}"#;
        let (persisted, legacy) = parse_persisted(old).unwrap();
        assert_eq!(legacy.as_deref(), Some("CLE-DE-TEST"));
        assert_eq!(persisted.immich.as_ref().unwrap().base_url, "https://immich.invalid");
        let rewritten = String::from_utf8(serde_json::to_vec_pretty(&persisted).unwrap()).unwrap();
        assert!(!rewritten.contains("api_key") && !rewritten.contains("CLE-DE-TEST"), "{rewritten}");
        assert!(rewritten.contains("https://immich.invalid"));

        // Même une valeur restée en mémoire n'est jamais sérialisée.
        let mut p = Persisted::default();
        p.immich = Some(ImmichServer { base_url: "https://immich.invalid".into(), legacy_api_key: Some("CLE".into()) });
        assert!(!serde_json::to_string(&p).unwrap().contains("CLE"));

        // Fichier déjà propre : rien à réécrire.
        let clean = br#"{"immich":{"base_url":"https://immich.invalid"}}"#;
        assert_eq!(parse_persisted(clean).unwrap().1, None);
        assert_eq!(parse_persisted(b"{}").unwrap().1, None);
    }

    #[test]
    fn immich_key_comes_from_the_keychain_then_from_memory() {
        let mem = Some("cle-memoire".to_string());
        assert_eq!(pick_immich_key(Ok(Some("cle-trousseau".into())), mem.clone()).as_deref(), Some("cle-trousseau"));
        assert_eq!(pick_immich_key(Ok(None), mem.clone()).as_deref(), Some("cle-memoire"));
        assert_eq!(pick_immich_key(Err("indisponible".into()), mem.clone()).as_deref(), Some("cle-memoire"));
        assert_eq!(pick_immich_key(Ok(Some("  ".into())), None), None);
        assert_eq!(pick_immich_key(Ok(None), None), None);
    }

    #[test]
    fn immich_protocol_paths_are_strict() {
        assert_eq!(immich_upstream_path("/thumbnail/abc-123/preview").as_deref(), Some("/api/assets/abc-123/thumbnail?size=preview"));
        assert_eq!(immich_upstream_path("/original/abc-123").as_deref(), Some("/api/assets/abc-123/original"));
        // Forme produite par `convertFileSrc(…, 'immich')` sous Windows.
        assert_eq!(
            immich_upstream_path("/thumbnail%2Fabc-123%2Fthumbnail").as_deref(),
            Some("/api/assets/abc-123/thumbnail?size=thumbnail")
        );
        for bad in ["/thumbnail%2F..%2Fx%2Fpreview", "/thumbnail%2Fa%252F%2Fpreview", "/original%2Fa%3Fx"] {
            assert!(immich_upstream_path(bad).is_none(), "{bad}");
        }
        for bad in ["/thumbnail/../x/preview", "/thumbnail/a/b/c", "/original/a%2F..", "/users/me", "/thumbnail/a/huge"] {
            assert!(immich_upstream_path(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn audit_p2_1_immich_key_only_over_https_or_local() {
        for ok in ["https://photos.example.com", "http://localhost:2283", "http://immich.local", "http://nas",
            "http://10.0.0.2:2283", "http://10.0.0.2", "http://127.0.0.1", "http://[::1]:2283", "http://nas.home.arpa"] {
            assert!(immich_key_transport_ok(ok), "{ok}");
        }
        for bad in ["http://photos.example.com", "http://8.8.8.8", "http://[2001:db8::1]", "ftp://nas", "pas une url"] {
            assert!(!immich_key_transport_ok(bad), "{bad}");
        }
    }

    #[test]
    fn immich_content_type_is_media_only() {
        assert_eq!(immich_content_type(Some("image/jpeg")), "image/jpeg");
        assert_eq!(immich_content_type(Some("image/webp; charset=binary")), "image/webp");
        assert_eq!(immich_content_type(Some("VIDEO/MP4")), "video/mp4");
        for bad in [None, Some(""), Some("text/html"), Some("image/svg+xml"), Some("application/javascript"),
            Some("image/"), Some("image/jpeg<script>"), Some("multipart/x-mixed-replace")] {
            assert_eq!(immich_content_type(bad), "application/octet-stream", "{bad:?}");
        }
    }

    #[test]
    fn audit_p2_16_more_executables_and_system_files() {
        let t = TempTree::new("exe2");
        let roots = vec![root(&t.0, true)];
        for name in ["aide.chm", "console.msc", "app.appref-ms", "x.xll", "s.sct", "c.wsc", "q.search-ms",
            "c.searchConnector-ms", "d.diagcab", "f.ps1xml", "j.jnlp", "x.xbap", "m.vb", "w.ws",
            "desktop.ini", "Desktop.INI", "desktop.ini. ", "autorun.inf", "folder.htt"] {
            assert!(
                matches!(evaluate(&roots, &[], &t.0.join(name), Access::Write), Verdict::Forbidden(_)),
                "écriture acceptée à tort : {name}"
            );
        }
        for name in ["desktop.jpg", "ini.cube", "photo.pcd", "chm.dng", "ws.xmp"] {
            assert!(matches!(evaluate(&roots, &[], &t.0.join(name), Access::Write), Verdict::Allowed(_)), "{name}");
        }
    }

    #[test]
    fn audit_p2_5_dev_origins_only_in_dev_builds() {
        let configured = ["https://api.example.com", "https://os.example.com"];
        for o in configured {
            assert!(builtin_origin_in(o, &configured, false) && builtin_origin_in(o, &configured, true));
            // Sans configuration : rien n'est autorisé d'office.
            assert!(!builtin_origin_in(o, &[], false) && !builtin_origin_in(o, &[], true), "{o} autorisé sans configuration");
        }
        for o in DEV_ORIGINS {
            assert!(!builtin_origin_in(o, &configured, false), "{o} autorisé sans confirmation dans une version publiée");
            assert!(builtin_origin_in(o, &configured, true));
        }
        assert!(!builtin_origin_in("http://localhost:1425", &configured, true));
        // La capability de production ne contient plus le kaona-api local, ni aucun hôte distant.
        let caps = include_str!("../capabilities/main.json");
        assert!(!caps.contains("8788") && !caps.contains("https://"));
    }

    #[test]
    fn audit_p2_1_prompt_names_the_key() {
        let plain = network_origin_prompt("https://photos.example.com", false);
        assert!(!plain.contains("clé"));
        let with_key = network_origin_prompt("https://photos.example.com", true);
        assert!(with_key.contains("clé d'API Immich sera envoyée"));
        assert!(!with_key.contains("pas chiffrée"));
        let lan = network_origin_prompt("http://10.0.0.2:2283", true);
        assert!(lan.contains("clé d'API Immich") && lan.contains("pas chiffrée (HTTP)"));
    }

    #[test]
    fn audit_p2_7_key_follows_the_origin() {
        let a = "https://immich.example.com";
        assert_eq!(immich_key_update(Some(a), a, "  nouvelle  "), ImmichKeyUpdate::Set("nouvelle".into()));
        assert_eq!(immich_key_update(Some(a), a, ""), ImmichKeyUpdate::Keep, "même serveur, champ vide");
        assert_eq!(immich_key_update(Some(a), "https://autre.example.com", ""), ImmichKeyUpdate::Forget);
        assert_eq!(immich_key_update(None, a, " "), ImmichKeyUpdate::Forget);
        // Chemins de l'API servis par Rust : liste fermée.
        for (m, p) in [("GET", "/api/server/ping"), ("GET", "/api/server-info/ping"), ("GET", "/api/albums"),
            ("GET", "/api/albums/0b5c6d1e-aaaa-4bbb-8ccc-123456789abc"), ("POST", "/api/search/metadata")] {
            assert!(immich_api_path_ok(m, p), "{m} {p}");
        }
        for (m, p) in [("GET", "/api/users/me"), ("DELETE", "/api/albums"), ("POST", "/api/albums"),
            ("GET", "/api/albums/../users"), ("GET", "/api/albums/a?x=1"), ("GET", "/api/albums/"),
            ("GET", "/api/search/metadata"), ("POST", "/api/search/metadata/../x"), ("GET", "//evil.example/api/albums"),
            ("PUT", "/api/server/ping")] {
            assert!(!immich_api_path_ok(m, p), "{m} {p}");
        }
        // Statut : jamais la clé, seulement sa présence et sa persistance.
        let st = immich_status_from(true, &Ok(Some("k".into())), &None);
        assert!(st.has_key && st.key_persisted);
        let st = immich_status_from(true, &Err("pas de trousseau".into()), &Some("k".into()));
        assert!(st.has_key && !st.key_persisted, "trousseau indisponible : mémoire seulement");
        let json = serde_json::to_string(&st).unwrap();
        assert!(!json.contains("\"k\""), "{json}");
    }

    #[test]
    fn audit_p2_9_prompt_says_read_or_write() {
        let p = Path::new("/photos/2024");
        assert!(path_access_prompt(p, false).contains("sans les modifier"));
        assert!(path_access_prompt(p, true).contains("lire et modifier"));
    }

    #[test]
    fn audit_p2_14_implicit_grants_are_purged() {
        let mk = |p: &str, dir: bool, origin: &str| RootEntry { path: PathBuf::from(p), dir, write: true, origin: origin.into() };
        let mut list = vec![
            mk("/d/Bureau/a.psd", false, "recent-psd"),
            mk("/d/Photos", true, "open-with"),
            mk("/d/Photos/x.dng", false, "open-with"),
            mk("/d/Choisi", true, "dialog"),
            mk("/d/Tapé", true, "user-confirmed"),
        ];
        assert!(purge_implicit_grants(&mut list));
        let kept: Vec<_> = list.iter().map(|r| r.path.to_string_lossy().into_owned()).collect();
        assert_eq!(kept, vec!["/d/Photos/x.dng", "/d/Choisi", "/d/Tapé"]);
        assert!(!purge_implicit_grants(&mut list), "rien à réécrire la seconde fois");
    }
}
