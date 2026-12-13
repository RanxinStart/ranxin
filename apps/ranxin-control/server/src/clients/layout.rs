// Keep existing database records usable without a data migration.
pub(super) fn compose_path(path: &str, root: &str) -> String {
    let root = root.trim_end_matches('/');
    let prefix = format!("{root}/");
    let relative = path.strip_prefix(&prefix).unwrap_or(path);
    if relative.starts_with('/') {
        return path.to_owned();
    }
    let relative = relative.strip_prefix("./").unwrap_or(relative);
    let group = match relative.split_once('/') {
        Some(("ranxin-data", _)) => "infra/",
        Some((
            "ranxin-view"
            | "ranxin-control"
            | "ranxin-tools"
            | "ranxin-agent-memory"
            | "ranxin-skill",
            _,
        )) => "apps/",
        _ => "",
    };
    format!("{root}/{group}{relative}")
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn resolve_old_and_current_paths() {
        for (old, new) in [
            (
                "ranxin-tools/docker-compose.yaml",
                "/projects/apps/ranxin-tools/docker-compose.yaml",
            ),
            (
                "/projects/ranxin-data/docker-compose.yaml",
                "/projects/infra/ranxin-data/docker-compose.yaml",
            ),
            (
                "apps/ranxin-view/docker-compose.yaml",
                "/projects/apps/ranxin-view/docker-compose.yaml",
            ),
            ("docker-compose.yml", "/projects/docker-compose.yml"),
            ("/other/ranxin-view/app.yml", "/other/ranxin-view/app.yml"),
        ] {
            assert_eq!(compose_path(old, "/projects/"), new);
        }
    }
}
