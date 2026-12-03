//! Remembers the Classy address and the pairing token on this computer.

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Saved {
    pub server: String,
    #[serde(default)]
    pub token: Option<String>,
}

/// Where the connection is kept. The token is not put in the page's local storage.
pub fn pairing_path() -> Option<PathBuf> {
    config_dir().map(|dir| dir.join("pairing.json"))
}

fn config_dir() -> Option<PathBuf> {
    if let Some(dir) = env_path("XDG_CONFIG_HOME") {
        return Some(dir.join("classy-toolbar"));
    }
    if let Some(home) = env_path("HOME") {
        return Some(home.join(".config").join("classy-toolbar"));
    }
    env_path("APPDATA").map(|dir| dir.join("classy-toolbar"))
}

fn env_path(key: &str) -> Option<PathBuf> {
    let value = std::env::var(key).ok()?;
    if value.is_empty() {
        None
    } else {
        Some(PathBuf::from(value))
    }
}

pub fn read_pairing(path: &Path) -> Option<Saved> {
    let bytes = std::fs::read(path).ok()?;
    serde_json::from_slice(&bytes).ok()
}

pub fn write_pairing(path: &Path, saved: &Saved) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|_| "Could not save the connection".to_string())?;
    }
    let body =
        serde_json::to_vec(saved).map_err(|_| "Could not save the connection".to_string())?;
    std::fs::write(path, body).map_err(|_| "Could not save the connection".to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_the_server_and_drops_a_cleared_token() {
        let path =
            std::env::temp_dir().join(format!("classy-toolbar-pairing-{}", std::process::id()));
        let saved = Saved {
            server: "http://localhost:3000".to_string(),
            token: Some("toolbar-token".to_string()),
        };
        write_pairing(&path, &saved).expect("write");
        assert_eq!(read_pairing(&path), Some(saved));
        write_pairing(
            &path,
            &Saved {
                server: "http://localhost:3000".to_string(),
                token: None,
            },
        )
        .expect("clear");
        assert_eq!(read_pairing(&path).and_then(|saved| saved.token), None);
        let _ = std::fs::remove_file(path);
    }
}
