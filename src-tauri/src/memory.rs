//! Non-destructive memory & Cache Storage compaction helper (preserves logins).

pub const COMPACT_MEMORY_JS: &str = r#"(function(){
  if (window.__tiktoknowCompactMemory) window.__tiktoknowCompactMemory();
  if (window.caches && caches.keys) {
    caches.keys().then(function(keys){
      keys.forEach(function(key){ caches.delete(key); });
    }).catch(function(){});
  }
  if (window.showToast) window.showToast('Compacted memory and cache');
})();"#;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compact_memory_js_preserves_storage_and_clears_caches() {
        assert!(COMPACT_MEMORY_JS.contains("__tiktoknowCompactMemory"));
        assert!(COMPACT_MEMORY_JS.contains("caches.keys"));
        assert!(COMPACT_MEMORY_JS.contains("caches.delete"));
        assert!(!COMPACT_MEMORY_JS.contains("localStorage.clear"));
        assert!(!COMPACT_MEMORY_JS.contains("sessionStorage.clear"));
    }
}
