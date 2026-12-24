use url::Url;

/// Allowlist of URL schemes that may be handed to the OS shell opener.
/// `javascript:`, `data:`, `vbscript:`, `file:` etc. are refused.
const ALLOWED_SCHEMES: [&str; 3] = ["http", "https", "mailto"];

pub fn validate_external_url(url: &str) -> Result<Url, String> {
    let parsed = Url::parse(url.trim()).map_err(|e| format!("invalid URL: {e}"))?;
    let scheme = parsed.scheme().to_ascii_lowercase();
    if !ALLOWED_SCHEMES.contains(&scheme.as_str()) {
        return Err(format!(
            "scheme '{scheme}' is not allowed for external opening"
        ));
    }
    Ok(parsed)
}

#[cfg(feature = "tauri-app")]
pub(crate) fn open_safe_url_internal(url: &str) -> Result<(), String> {
    let parsed = validate_external_url(url)?;
    open::that(parsed.as_str()).map_err(|e| e.to_string())?;
    Ok(())
}

/// Open a URL in the OS default browser / handler.
#[cfg(feature = "tauri-app")]
#[tauri::command]
pub async fn open_external_url(url: String) -> Result<(), String> {
    open_safe_url_internal(&url)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_allowed_schemes_and_rejects_dangerous_ones() {
        assert!(validate_external_url("https://www.tiktok.com/@user").is_ok());
        assert!(validate_external_url("http://example.com").is_ok());
        assert!(validate_external_url("mailto:test@example.com").is_ok());
        assert!(validate_external_url("javascript:alert(1)").is_err());
        assert!(validate_external_url("file:///C:/Windows/System32/cmd.exe").is_err());
        assert!(validate_external_url("data:text/html,<h1>x</h1>").is_err());
        assert!(validate_external_url("vbscript:msgbox(1)").is_err());
        assert!(validate_external_url("not a url").is_err());
    }
}
