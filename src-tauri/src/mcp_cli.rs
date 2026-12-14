// Mode CLI headless (`--cli`) et Serveur MCP JSON-RPC 2.0 sur stdio (`--mcp`)
// intégrés directement au binaire `kaona-darkroom.exe` pour pilotage externe par agents IA et scripts.

use serde_json::{json, Value};
use std::fs;
use std::io::{self, BufRead, Read, Write};
use std::path::Path;

use crate::cr3_lrcat::{
    import_lrcat_catalog_sync, inspect_scientific_or_modern_header, list_kaona_create_bundles,
    parse_cr3_bytes,
};
use crate::dng::parse_dng_or_tiff_bytes;
use crate::scan::scan_paths_headless;

#[cfg(target_os = "windows")]
fn attach_parent_console_if_available() {
    #[link(name = "kernel32")]
    extern "system" {
        fn AttachConsole(dw_process_id: u32) -> i32;
    }
    const ATTACH_PARENT_PROCESS: u32 = 0xFFFF_FFFF;
    unsafe {
        let _ = AttachConsole(ATTACH_PARENT_PROCESS);
    }
}

#[cfg(not(target_os = "windows"))]
fn attach_parent_console_if_available() {}

fn build_capabilities_value() -> Value {
    json!({
        "app": "Kaona Darkroom",
        "version": env!("CARGO_PKG_VERSION"),
        "modes": ["gui", "cli", "mcp"],
        "photoFormats": ["DNG", "CR2", "CR3", "ARW", "NEF", "RAF", "RW2", "ORF", "PEF", "SRW", "RWL", "JPEG", "PNG", "TIFF", "WebP", "AVIF", "HEIC", "JXL", "HDR", "EXR", "FITS"],
        "rawSensorPipeline": "14/16-bit Bayer PPG & Fujifilm X-Trans 6x6 -> 32-bit Linear Float -> RGBA16F WebGL2 + Guided Filter Local Tone Mapping",
        "multiLayerFormats": ["PSD", "PSB", "TIFF-37724", "ORA", "XCF", "KRA", "PDN", "AFPHOTO", "SVG"],
        "studioBitDepths": [8, 16, 32],
        "adobeBinaryPacks": ["ABR", "ACO", "ASE", "ASL", "ATN", "GRD", "PAT", "ICC"],
        "colorScience": ["AgX Cinema", "Filmic Sigmoid", "CMJ ColorSlice", "Oklab Look Transfer", "Ultra HDR ISO 21496-1", "ICC Soft Proofing"],
        "crossPlatform": ["Windows 10/11 x64/ARM64", "macOS 12+ Universal (Apple Silicon & Intel)", "Ubuntu 22.04/24.04 Linux (.deb / .rpm / .AppImage)"],
        "studioParityV21": ["Unified 10-Menu Bar", "Atomic Ctrl+S In-Place", "Multi-Layer Align/Distribute", "Pin Warp & Cylinder Warp", "Interactive Blur Gallery", "19-Effect Filter Gallery", "Area Type & Live Warp Text", "Guided Upright + Constrain Crop X/Y"],
        "releaseArchitectureV22": ["WebGL2 Hardware 27-Mode Compositor", "Cancelable ES Module Worker Pool", "PSB 64-bit >2GB Read/Write", "Lossless Smart Objects & Smart Filters (lnk2/SoLd/FMsk)", "Multi-Layer TIFF Tag 37724", "1-Click SHA-256 In-App Updater"],
        "bridges": ["Kaona Lens", "Kaona Create Timeline Bundle", "Catalog .lrcat", "GPX Tracklog"]
    })
}

fn inspect_file_json(path_str: &str) -> Result<Value, String> {
    let p = Path::new(path_str);
    if !p.exists() || !p.is_file() {
        return Err(format!("Fichier introuvable : {}", path_str));
    }
    let bytes = fs::read(p).map_err(|e| format!("Lecture impossible ({}) : {}", path_str, e))?;
    let ext = p
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_uppercase();

    if let Some(dng) = parse_dng_or_tiff_bytes(&bytes).or_else(|| parse_cr3_bytes(&bytes)) {
        return Ok(json!({
            "path": path_str,
            "format": ext,
            "fileSize": bytes.len(),
            "width": dng.width,
            "height": dng.height,
            "cameraMake": dng.camera_make,
            "cameraModel": dng.camera_model,
            "lensModel": dng.lens_model,
            "focalLength": dng.focal_length,
            "aperture": dng.aperture,
            "shutterSpeed": dng.shutter_speed,
            "iso": dng.iso,
            "dngCompression": dng.dng_compression,
            "dngCompressionLabel": dng.dng_compression_label,
            "hasEmbeddedJpeg": dng.embedded_jpeg.is_some(),
            "embeddedJpegBytes": dng.embedded_jpeg.as_ref().map(|v| v.len()).unwrap_or(0)
        }));
    }

    if let Some((w, h)) = inspect_scientific_or_modern_header(&bytes) {
        return Ok(json!({
            "path": path_str,
            "format": ext,
            "fileSize": bytes.len(),
            "width": w,
            "height": h
        }));
    }

    if bytes.len() >= 26 && (&bytes[0..4] == b"8BPS") {
        let version = u16::from_be_bytes([bytes[4], bytes[5]]);
        let channels = u16::from_be_bytes([bytes[12], bytes[13]]);
        let height = u32::from_be_bytes([bytes[14], bytes[15], bytes[16], bytes[17]]);
        let width = u32::from_be_bytes([bytes[18], bytes[19], bytes[20], bytes[21]]);
        let bit_depth = u16::from_be_bytes([bytes[22], bytes[23]]);
        return Ok(json!({
            "path": path_str,
            "format": if version == 2 { "PSB" } else { "PSD" },
            "fileSize": bytes.len(),
            "width": width,
            "height": height,
            "channels": channels,
            "bitDepth": bit_depth
        }));
    }

    Ok(json!({
        "path": path_str,
        "format": ext,
        "fileSize": bytes.len()
    }))
}

fn run_cli_mode(args: &[String]) -> i32 {
    attach_parent_console_if_available();
    let sub_args: Vec<&str> = args
        .iter()
        .skip(1)
        .map(|s| s.as_str())
        .filter(|s| *s != "--cli")
        .collect();

    let cmd = sub_args.first().copied().unwrap_or("version");
    let mut stdout = io::stdout().lock();

    match cmd {
        "version" | "--version" | "-v" => {
            let _ = writeln!(stdout, "{}", serde_json::to_string_pretty(&build_capabilities_value()).unwrap_or_default());
            let _ = stdout.flush();
            0
        }
        "help" | "--help" | "-h" => {
            let help = json!({
                "usage": [
                    "kaona-darkroom --cli version",
                    "kaona-darkroom --cli scan <folder_or_file>",
                    "kaona-darkroom --cli inspect <file>",
                    "kaona-darkroom --cli import-lrcat <catalog.lrcat>",
                    "kaona-darkroom --cli list-create-bundles",
                    "kaona-darkroom --mcp"
                ],
                "capabilities": build_capabilities_value()
            });
            let _ = writeln!(stdout, "{}", serde_json::to_string_pretty(&help).unwrap_or_default());
            let _ = stdout.flush();
            0
        }
        "scan" => {
            let targets: Vec<String> = sub_args.iter().skip(1).map(|s| (*s).to_string()).collect();
            if targets.is_empty() {
                let _ = writeln!(stdout, "{}", json!({ "error": "Chemin manquant pour scan" }));
                return 1;
            }
            let res = scan_paths_headless(&targets);
            let _ = writeln!(stdout, "{}", serde_json::to_string_pretty(&res).unwrap_or_default());
            let _ = stdout.flush();
            0
        }
        "inspect" => {
            let Some(target) = sub_args.get(1) else {
                let _ = writeln!(stdout, "{}", json!({ "error": "Chemin fichier manquant pour inspect" }));
                return 1;
            };
            match inspect_file_json(target) {
                Ok(val) => {
                    let _ = writeln!(stdout, "{}", serde_json::to_string_pretty(&val).unwrap_or_default());
                    let _ = stdout.flush();
                    0
                }
                Err(err) => {
                    let _ = writeln!(stdout, "{}", json!({ "error": err }));
                    let _ = stdout.flush();
                    1
                }
            }
        }
        "import-lrcat" => {
            let Some(target) = sub_args.get(1) else {
                let _ = writeln!(stdout, "{}", json!({ "error": "Chemin .lrcat manquant" }));
                return 1;
            };
            match import_lrcat_catalog_sync(target) {
                Ok(res) => {
                    let _ = writeln!(stdout, "{}", serde_json::to_string_pretty(&res).unwrap_or_default());
                    let _ = stdout.flush();
                    0
                }
                Err(err) => {
                    let _ = writeln!(stdout, "{}", json!({ "error": err }));
                    let _ = stdout.flush();
                    1
                }
            }
        }
        "list-create-bundles" => {
            let bundles = list_kaona_create_bundles();
            let _ = writeln!(stdout, "{}", serde_json::to_string_pretty(&bundles).unwrap_or_default());
            let _ = stdout.flush();
            0
        }
        other => {
            let _ = writeln!(stdout, "{}", json!({ "error": format!("Commande CLI inconnue : {}", other) }));
            let _ = stdout.flush();
            1
        }
    }
}

fn mcp_tools_list() -> Value {
    json!({
        "tools": [
            {
                "name": "app_capabilities",
                "description": "Retourne la version, les codecs RAW/HDR/multi-calques supportés et les ponts Kaona Suite de Kaona Darkroom.",
                "inputSchema": {
                    "type": "object",
                    "properties": {}
                }
            },
            {
                "name": "catalog_scan_folder",
                "description": "Scanne récursivement un dossier ou fichier photo (DNG, CR3, RAW, JPEG, TIFF, AVIF, JXL, HDR, EXR, FITS) et retourne les métadonnées EXIF.",
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "path": { "type": "string", "description": "Chemin absolu du dossier ou du fichier photo" }
                    },
                    "required": ["path"]
                }
            },
            {
                "name": "catalog_import_lrcat",
                "description": "Importe en lecture seule un catalogue SQLite .lrcat (Lightroom Classic) : notes, drapeaux, collections et réglages.",
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "path": { "type": "string", "description": "Chemin absolu du fichier .lrcat" }
                    },
                    "required": ["path"]
                }
            },
            {
                "name": "raw_inspect_file",
                "description": "Inspecte l'en-tête binaire et les tags EXIF/IFD d'un fichier DNG, Canon CR3, PSD/PSB, Radiance HDR, OpenEXR ou FITS.",
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "path": { "type": "string", "description": "Chemin absolu du fichier à inspecter" }
                    },
                    "required": ["path"]
                }
            },
            {
                "name": "create_list_bundles",
                "description": "Liste les compositions multi-calques exportées vers la timeline de Kaona Create (%APPDATA%/Kaona/CreateImports).",
                "inputSchema": {
                    "type": "object",
                    "properties": {}
                }
            }
        ]
    })
}

fn handle_mcp_request(req: &Value) -> Option<Value> {
    let method = req.get("method").and_then(|m| m.as_str()).unwrap_or("");
    let id = req.get("id").cloned();

    // Notifications sans id (ex. notifications/initialized)
    if id.is_none() || method.starts_with("notifications/") {
        return None;
    }
    let rpc_id = id.unwrap_or(Value::Null);

    match method {
        "initialize" => Some(json!({
            "jsonrpc": "2.0",
            "id": rpc_id,
            "result": {
                "protocolVersion": "2024-11-05",
                "capabilities": {
                    "tools": { "listChanged": false }
                },
                "serverInfo": {
                    "name": "kaona-darkroom-mcp",
                    "version": env!("CARGO_PKG_VERSION")
                }
            }
        })),
        "ping" => Some(json!({
            "jsonrpc": "2.0",
            "id": rpc_id,
            "result": {}
        })),
        "tools/list" => Some(json!({
            "jsonrpc": "2.0",
            "id": rpc_id,
            "result": mcp_tools_list()
        })),
        "tools/call" => {
            let params = req.get("params").cloned().unwrap_or_else(|| json!({}));
            let tool_name = params.get("name").and_then(|n| n.as_str()).unwrap_or("");
            let args = params.get("arguments").cloned().unwrap_or_else(|| json!({}));

            let call_res: Result<Value, String> = match tool_name {
                "app_capabilities" => Ok(build_capabilities_value()),
                "catalog_scan_folder" => {
                    let path = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
                    if path.is_empty() {
                        Err("Paramètre 'path' requis".into())
                    } else {
                        let res = scan_paths_headless(&[path.to_string()]);
                        serde_json::to_value(res).map_err(|e| e.to_string())
                    }
                }
                "catalog_import_lrcat" => {
                    let path = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
                    import_lrcat_catalog_sync(path)
                        .and_then(|r| serde_json::to_value(r).map_err(|e| e.to_string()))
                }
                "raw_inspect_file" => {
                    let path = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
                    inspect_file_json(path)
                }
                "create_list_bundles" => {
                    serde_json::to_value(list_kaona_create_bundles()).map_err(|e| e.to_string())
                }
                unknown => Err(format!("Outil MCP inconnu : {}", unknown)),
            };

            match call_res {
                Ok(val) => Some(json!({
                    "jsonrpc": "2.0",
                    "id": rpc_id,
                    "result": {
                        "content": [
                            {
                                "type": "text",
                                "text": serde_json::to_string_pretty(&val).unwrap_or_default()
                            }
                        ],
                        "isError": false
                    }
                })),
                Err(err) => Some(json!({
                    "jsonrpc": "2.0",
                    "id": rpc_id,
                    "result": {
                        "content": [
                            {
                                "type": "text",
                                "text": err
                            }
                        ],
                        "isError": true
                    }
                })),
            }
        }
        _ => Some(json!({
            "jsonrpc": "2.0",
            "id": rpc_id,
            "error": {
                "code": -32601,
                "message": format!("Méthode MCP non supportée : {}", method)
            }
        })),
    }
}

fn run_mcp_stdio_server() -> i32 {
    let stdin = io::stdin();
    let mut reader = io::BufReader::new(stdin.lock());
    let mut stdout = io::stdout().lock();

    loop {
        let mut line = String::new();
        let n = match reader.read_line(&mut line) {
            Ok(0) => break,
            Ok(n) => n,
            Err(_) => break,
        };
        if n == 0 {
            break;
        }
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }

        // Support du cadrage Content-Length: <N> (style LSP/MCP) ET du JSON-RPC délimité par saut de ligne
        if let Some(rest) = trimmed.strip_prefix("Content-Length:").or_else(|| trimmed.strip_prefix("content-length:")) {
            let content_len = rest.trim().parse::<usize>().unwrap_or(0);
            // Consommer les en-têtes restants jusqu'à la ligne vide
            loop {
                let mut hdr = String::new();
                if reader.read_line(&mut hdr).unwrap_or(0) == 0 || hdr.trim().is_empty() {
                    break;
                }
            }
            if content_len > 0 && content_len <= 16 * 1024 * 1024 {
                let mut body = vec![0u8; content_len];
                if reader.read_exact(&mut body).is_ok() {
                    if let Ok(req) = serde_json::from_slice::<Value>(&body) {
                        if let Some(resp) = handle_mcp_request(&req) {
                            let serialized = serde_json::to_string(&resp).unwrap_or_default();
                            let _ = write!(stdout, "Content-Length: {}\r\n\r\n{}", serialized.len(), serialized);
                            let _ = stdout.flush();
                        }
                    }
                }
            }
            continue;
        }

        if let Ok(req) = serde_json::from_str::<Value>(trimmed) {
            if let Some(resp) = handle_mcp_request(&req) {
                let serialized = serde_json::to_string(&resp).unwrap_or_default();
                let _ = writeln!(stdout, "{}", serialized);
                let _ = stdout.flush();
            }
        }
    }
    0
}

/// Intercepte `--mcp` ou `--cli` dès le démarrage du processus avant d'initialiser la fenêtre Tauri.
/// Retourne `true` si un mode headless a été traité (et termine avec le code de sortie approprié).
pub fn try_handle_cli_or_mcp_from_env() -> bool {
    let args: Vec<String> = std::env::args().collect();
    if args.iter().any(|a| a == "--mcp") {
        let code = run_mcp_stdio_server();
        std::process::exit(code);
    }
    if args.iter().any(|a| a == "--cli") {
        let code = run_cli_mode(&args);
        std::process::exit(code);
    }
    false
}
