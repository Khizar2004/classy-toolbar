//! The Classy server's toolbar routes. The bearer token never leaves this process.

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::Duration;
use url::Url;

#[derive(Clone)]
pub struct Pairing {
    pub server: Url,
    pub token: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct SessionRef {
    pub id: String,
    pub title: String,
}

#[derive(Deserialize)]
struct Paired {
    token: String,
    session: SessionRef,
}

#[derive(Deserialize)]
struct ApiError {
    error: String,
}

/// The server's base URL: https, or http only for this machine (local development).
pub fn parse_server(raw: &str) -> Result<Url, String> {
    let url = Url::parse(raw.trim())
        .map_err(|_| "Enter the Classy address, like https://classy.example.ca".to_string())?;
    let local = matches!(url.host_str(), Some("localhost" | "127.0.0.1"));
    match url.scheme() {
        "https" => Ok(url),
        "http" if local => Ok(url),
        _ => Err("The Classy address must start with https://".to_string()),
    }
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|_| "Could not start the network client".to_string())
}

async fn read<T: DeserializeOwned>(response: reqwest::Response) -> Result<T, String> {
    let status = response.status();
    if status.is_success() {
        return response
            .json::<T>()
            .await
            .map_err(|_| "The server sent an unexpected reply".to_string());
    }
    let message = response
        .json::<ApiError>()
        .await
        .map(|body| body.error)
        .unwrap_or_default();
    Err(if message.is_empty() {
        format!("The server answered {status}")
    } else {
        message
    })
}

fn endpoint(server: &Url, path: &str) -> Result<Url, String> {
    server
        .join(path)
        .map_err(|_| "Bad server address".to_string())
}

/// Trades the one-time dashboard code for a token scoped to that class.
pub async fn pair(server: Url, code: &str) -> Result<(Pairing, SessionRef), String> {
    let body = serde_json::json!({ "code": code.trim() });
    let response = client()?
        .post(endpoint(&server, "/api/toolbar/pair")?)
        .json(&body)
        .send()
        .await
        .map_err(|_| "Could not reach the Classy server".to_string())?;
    let paired: Paired = read(response).await?;
    Ok((
        Pairing {
            server,
            token: paired.token,
        },
        paired.session,
    ))
}

#[derive(Debug, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ToolbarStatus {
    pub status: String,
    #[serde(default)]
    pub prompt: Option<String>,
    #[serde(default)]
    pub next_prompt: Option<String>,
    pub participant_count: i64,
}

/// Checks the class payload has the fields the strip renders. Extra fields are kept by the caller.
pub fn parse_status(value: &Value) -> Result<ToolbarStatus, String> {
    serde_json::from_value(value.clone())
        .map_err(|_| "The server sent an unexpected reply".to_string())
}

pub async fn get(pairing: &Pairing, path: &str) -> Result<Value, String> {
    let response = client()?
        .get(endpoint(&pairing.server, path)?)
        .bearer_auth(&pairing.token)
        .send()
        .await
        .map_err(|_| "Could not reach the Classy server".to_string())?;
    read(response).await
}

pub async fn post(pairing: &Pairing, path: &str, body: Value) -> Result<Value, String> {
    let response = client()?
        .post(endpoint(&pairing.server, path)?)
        .bearer_auth(&pairing.token)
        .json(&body)
        .send()
        .await
        .map_err(|_| "Could not reach the Classy server".to_string())?;
    read(response).await
}

#[cfg(test)]
mod tests {
    use super::{parse_server, parse_status};

    #[test]
    fn accepts_https_and_local_http() {
        assert!(parse_server("https://classy.example.ca").is_ok());
        assert!(parse_server(" http://localhost:3100 ").is_ok());
        assert!(parse_server("http://127.0.0.1:3000").is_ok());
    }

    #[test]
    fn refuses_plain_http_elsewhere_and_junk() {
        assert!(parse_server("http://classy.example.ca").is_err());
        assert!(parse_server("ftp://localhost").is_err());
        assert!(parse_server("classy.example.ca").is_err());
    }

    #[test]
    fn parses_the_v2_payload_including_results_and_reactions() {
        let raw = serde_json::json!({
            "status": "live",
            "prompt": "What is a BST?",
            "nextPrompt": "Draw one",
            "participantCount": 12,
            "bars": [{ "label": "A tree", "count": 7, "percent": 58, "correct": true }],
            "result": { "percentCorrect": 58, "correctCount": 7, "responseCount": 12, "needsReview": false },
            "confidence": [{ "label": "Sure", "total": 8, "right": 6, "wrong": 2 }],
            "roster": [{ "code": "AA11", "answered": true, "inRoom": true }],
            "reactions": {
                "counts": { "got_it": 0, "lost": 3, "slow_down": 0, "example": 0 },
                "spike": { "kind": "lost", "count": 3, "text": "Lost: 3, slow down?" }
            },
            "questions": [{ "id": "q1", "prompt": "What is a BST?" }]
        });
        let parsed = parse_status(&raw).expect("payload");
        assert_eq!(parsed.prompt.as_deref(), Some("What is a BST?"));
        assert_eq!(parsed.next_prompt.as_deref(), Some("Draw one"));
        assert_eq!(parsed.participant_count, 12);
        assert!(raw.get("bars").is_some());
        assert!(raw.get("reactions").is_some());
    }

    #[test]
    fn rejects_a_payload_without_the_count() {
        let raw = serde_json::json!({ "status": "live", "prompt": "What is a BST?" });
        assert!(parse_status(&raw).is_err());
    }
}
