//! Canal de distribution de l'application : installeur direct (NSIS, `.dmg`, `.deb`, `.AppImage`)
//! ou paquet MSIX (Microsoft Store).
//!
//! Dans un paquet MSIX, c'est le Store qui installe les mises à jour : l'updater intégré
//! (`download_and_launch_update`) est coupé, et le lancement au démarrage par la clé `Run`
//! aussi (le chemin de l'exécutable sous `WindowsApps` change à chaque version).

/// Canal d'une installation par installeur direct.
pub const CHANNEL_DIRECT: &str = "direct";
/// Canal d'un paquet MSIX (Microsoft Store ou installation locale d'un `.msix`).
pub const CHANNEL_MSIX: &str = "msix";

/// Vrai quand le processus tourne avec une identité de paquet MSIX.
///
/// `GetCurrentPackageFullName` renvoie `APPMODEL_ERROR_NO_PACKAGE` (15700) hors paquet, et
/// `ERROR_INSUFFICIENT_BUFFER` (122) quand le processus a une identité (le tampon de taille 0
/// demande seulement la longueur du nom).
pub fn is_msix_packaged() -> bool {
    #[cfg(target_os = "windows")]
    {
        use std::sync::OnceLock;
        static PACKAGED: OnceLock<bool> = OnceLock::new();
        *PACKAGED.get_or_init(|| {
            #[link(name = "kernel32")]
            extern "system" {
                fn GetCurrentPackageFullName(package_full_name_length: *mut u32, package_full_name: *mut u16) -> i32;
            }
            const ERROR_SUCCESS: i32 = 0;
            const ERROR_INSUFFICIENT_BUFFER: i32 = 122;
            let mut len: u32 = 0;
            let rc = unsafe { GetCurrentPackageFullName(&mut len, std::ptr::null_mut()) };
            rc == ERROR_INSUFFICIENT_BUFFER || rc == ERROR_SUCCESS
        })
    }
    #[cfg(not(target_os = "windows"))]
    {
        false
    }
}

/// Canal de distribution courant (`"msix"` ou `"direct"`).
pub fn distribution_channel() -> &'static str {
    if is_msix_packaged() {
        CHANNEL_MSIX
    } else {
        CHANNEL_DIRECT
    }
}

/// Message renvoyé par l'updater intégré dans un paquet MSIX.
pub const MSIX_UPDATE_REFUSED: &str =
    "Mise à jour gérée par le Microsoft Store : l'updater intégré est désactivé dans le paquet MSIX.";

/// Message renvoyé par le lancement au démarrage dans un paquet MSIX.
pub const MSIX_STARTUP_REFUSED: &str =
    "Lancement au démarrage indisponible dans la version Microsoft Store : utilisez Paramètres Windows > Applications > Démarrage.";

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn processus_de_test_hors_paquet() {
        // `cargo test` ne tourne jamais dans un paquet MSIX.
        assert!(!is_msix_packaged());
        assert_eq!(distribution_channel(), CHANNEL_DIRECT);
    }
}
