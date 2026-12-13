use super::model::{LoginRequest, LoginResponse};
use crate::{error::AppError, extract::Json as RequestJson, state::AppState};
use axum::{
    extract::{ConnectInfo, Request, State},
    http::HeaderMap,
    Json,
};
use serde_json::{json, Value};
use std::net::{IpAddr, SocketAddr};

pub async fn login(
    State(state): State<AppState>,
    request: Request,
) -> Result<Json<LoginResponse>, AppError> {
    let ip = client_ip(&request, &state.config.trusted_proxy_ips);
    let RequestJson(body) =
        <RequestJson<LoginRequest> as axum::extract::FromRequest<AppState>>::from_request(
            request, &state,
        )
        .await?;
    Ok(Json(state.auth.login(&ip, &body).await?))
}

pub async fn verify(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Value>, AppError> {
    state.auth.bearer(&headers)?;
    Ok(Json(json!({"status":"ok","message":"Token is valid"})))
}

pub fn client_ip(request: &Request, trusted_proxy_ips: &[IpAddr]) -> String {
    client_ip_from_parts(
        request.headers(),
        request
            .extensions()
            .get::<ConnectInfo<SocketAddr>>()
            .map(|peer| peer.0.ip()),
        trusted_proxy_ips,
    )
}

fn client_ip_from_parts(
    headers: &HeaderMap,
    peer: Option<IpAddr>,
    trusted_proxy_ips: &[IpAddr],
) -> String {
    let Some(peer) = peer else {
        return "unknown".into();
    };
    if !trusted_proxy_ips.contains(&peer) {
        return peer.to_string();
    }
    let values: Vec<_> = headers.get_all("x-forwarded-for").iter().collect();
    if values.len() != 1 {
        return peer.to_string();
    }
    let Ok(value) = values[0].to_str() else {
        return peer.to_string();
    };
    let chain = value
        .split(',')
        .map(|value| value.trim().parse::<IpAddr>())
        .collect::<Result<Vec<_>, _>>();
    let Ok(chain) = chain else {
        return peer.to_string();
    };
    let mut current = peer;
    for hop in chain.into_iter().rev() {
        if !trusted_proxy_ips.contains(&current) {
            return current.to_string();
        }
        current = hop;
    }
    current.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn addresses(values: &[&str]) -> Vec<IpAddr> {
        values.iter().map(|value| value.parse().unwrap()).collect()
    }

    #[test]
    fn forwarding_is_disabled_without_explicit_trusted_peer() {
        let mut headers = HeaderMap::new();
        headers.insert("x-forwarded-for", "1.2.3.4".parse().unwrap());
        let peer = Some("10.1.2.3".parse().unwrap());
        assert_eq!(client_ip_from_parts(&headers, peer, &[]), "10.1.2.3");
        assert_eq!(
            client_ip_from_parts(&headers, peer, &addresses(&["10.1.2.4"])),
            "10.1.2.3"
        );
        assert_eq!(
            client_ip_from_parts(&headers, None, &addresses(&["10.1.2.3"])),
            "unknown"
        );
    }

    #[test]
    fn exact_trusted_chain_stops_at_first_untrusted_hop() {
        let mut headers = HeaderMap::new();
        headers.insert(
            "x-forwarded-for",
            "9.9.9.9, 1.2.3.4, 10.0.0.1, 10.0.0.2".parse().unwrap(),
        );
        let peer = Some("10.0.0.3".parse().unwrap());
        let trusted = addresses(&["10.0.0.1", "10.0.0.2", "10.0.0.3"]);
        assert_eq!(client_ip_from_parts(&headers, peer, &trusted), "1.2.3.4");
        assert_eq!(
            client_ip_from_parts(&headers, peer, &addresses(&["10.0.0.3"])),
            "10.0.0.2"
        );
    }

    #[test]
    fn malformed_or_duplicate_forwarding_falls_back_to_socket_peer() {
        let peer = Some("10.0.0.3".parse().unwrap());
        let trusted = addresses(&["10.0.0.3"]);
        for value in ["", "bad, 1.2.3.4", "1.2.3.4,", "1.2.3.4:80"] {
            let mut headers = HeaderMap::new();
            headers.insert("x-forwarded-for", value.parse().unwrap());
            assert_eq!(client_ip_from_parts(&headers, peer, &trusted), "10.0.0.3");
        }
        let mut headers = HeaderMap::new();
        headers.append("x-forwarded-for", "1.2.3.4".parse().unwrap());
        headers.append("x-forwarded-for", "5.6.7.8".parse().unwrap());
        assert_eq!(client_ip_from_parts(&headers, peer, &trusted), "10.0.0.3");
        assert_eq!(
            client_ip_from_parts(&HeaderMap::new(), peer, &trusted),
            "10.0.0.3"
        );
    }

    #[test]
    fn exact_ipv6_proxy_addresses_are_supported() {
        let mut headers = HeaderMap::new();
        headers.insert("x-forwarded-for", "2001:db8::123, fd00::2".parse().unwrap());
        let trusted = addresses(&["fd00::2", "fd00::3"]);
        assert_eq!(
            client_ip_from_parts(&headers, Some("fd00::3".parse().unwrap()), &trusted),
            "2001:db8::123"
        );
    }
}
