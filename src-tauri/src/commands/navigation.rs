/// Resolve a logical tray feed target to its TikTok URL.
#[cfg(any(feature = "tauri-app", test))]
pub(crate) fn feed_url(target: &str) -> &'static str {
    match target {
        "for_you" => "https://www.tiktok.com/foryou",
        "following" => "https://www.tiktok.com/following",
        "explore" => "https://www.tiktok.com/explore",
        "live" => "https://www.tiktok.com/live",
        "friends" => "https://www.tiktok.com/friends",
        "upload" => "https://www.tiktok.com/upload",
        "messages" => "https://www.tiktok.com/messages",
        _ => "https://www.tiktok.com/",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_every_known_feed_target_and_defaults_to_root() {
        assert_eq!(feed_url("for_you"), "https://www.tiktok.com/foryou");
        assert_eq!(feed_url("following"), "https://www.tiktok.com/following");
        assert_eq!(feed_url("friends"), "https://www.tiktok.com/friends");
        assert_eq!(feed_url("explore"), "https://www.tiktok.com/explore");
        assert_eq!(feed_url("live"), "https://www.tiktok.com/live");
        assert_eq!(feed_url("messages"), "https://www.tiktok.com/messages");
        assert_eq!(feed_url("upload"), "https://www.tiktok.com/upload");
        assert_eq!(feed_url("unknown"), "https://www.tiktok.com/");
    }
}
