//! Classy toolbar: reads the current PowerPoint slide, starts its linked question and stops it.

mod api;
mod process;
mod slides;
mod store;

use api::{Pairing, SessionRef};
use serde_json::{json, Value};
use slides::Reading;
use std::sync::Mutex;
use tauri::State;

#[derive(Default)]
struct AppState {
    pairing: Mutex<Option<Pairing>>,
}

fn current(state: &State<'_, AppState>) -> Result<Pairing, String> {
    state
        .pairing
        .lock()
        .map_err(|_| "Restart the toolbar".to_string())?
        .clone()
        .ok_or_else(|| "Pair with a class first".to_string())
}

fn remember(server: &str, pairing: &Pairing) {
    let Some(path) = store::pairing_path() else {
        return;
    };
    let saved = store::Saved {
        server: server.trim().to_string(),
        token: Some(pairing.token.clone()),
    };
    let _ = store::write_pairing(&path, &saved);
}

fn forget_token() {
    let Some(path) = store::pairing_path() else {
        return;
    };
    let Some(saved) = store::read_pairing(&path) else {
        return;
    };
    let _ = store::write_pairing(
        &path,
        &store::Saved {
            server: saved.server,
            token: None,
        },
    );
}

#[tauri::command]
async fn pair(
    state: State<'_, AppState>,
    server: String,
    code: String,
) -> Result<SessionRef, String> {
    let url = api::parse_server(&server)?;
    let (pairing, session) = api::pair(url, &code).await?;
    remember(&server, &pairing);
    *state
        .pairing
        .lock()
        .map_err(|_| "Restart the toolbar".to_string())? = Some(pairing);
    Ok(session)
}

#[tauri::command]
fn unpair(state: State<'_, AppState>) {
    if let Ok(mut pairing) = state.pairing.lock() {
        *pairing = None;
    }
    forget_token();
}

/// Loads a connection saved on a previous launch. A normal day can then Start without pairing again.
#[tauri::command]
fn restore_pairing(state: State<'_, AppState>) -> Result<bool, String> {
    let Some(path) = store::pairing_path() else {
        return Ok(false);
    };
    let Some(saved) = store::read_pairing(&path) else {
        return Ok(false);
    };
    let Some(token) = saved.token.filter(|token| !token.is_empty()) else {
        return Ok(false);
    };
    let Ok(server) = api::parse_server(&saved.server) else {
        return Ok(false);
    };
    *state
        .pairing
        .lock()
        .map_err(|_| "Restart the toolbar".to_string())? = Some(Pairing { server, token });
    Ok(true)
}

#[tauri::command]
fn remembered_server() -> Option<String> {
    let path = store::pairing_path()?;
    let saved = store::read_pairing(&path)?;
    if saved.server.is_empty() {
        None
    } else {
        Some(saved.server)
    }
}

#[tauri::command]
async fn session_status(state: State<'_, AppState>) -> Result<Value, String> {
    let value = api::get(&current(&state)?, "/api/toolbar/session").await?;
    api::parse_status(&value)?;
    Ok(value)
}

#[tauri::command]
async fn current_slide() -> Reading {
    tauri::async_runtime::spawn_blocking(slides::read)
        .await
        .unwrap_or(Reading::NotResponding)
}

/// Reads the slide on screen now and asks the server to push its question.
#[tauri::command]
async fn push_current(state: State<'_, AppState>) -> Result<Value, String> {
    let pairing = current(&state)?;
    let reading = tauri::async_runtime::spawn_blocking(slides::read)
        .await
        .unwrap_or(Reading::NotResponding);
    let Reading::Slide {
        slide_id,
        slide_index,
    } = reading
    else {
        return Ok(json!({ "status": "no_slide", "reading": reading }));
    };
    let body = json!({ "slideId": slide_id, "slideIndex": slide_index });
    api::post(&pairing, "/api/toolbar/push-by-slide", body).await
}

#[tauri::command]
async fn push_question(state: State<'_, AppState>, question_id: String) -> Result<Value, String> {
    api::post(
        &current(&state)?,
        "/api/toolbar/push",
        json!({ "questionId": question_id }),
    )
    .await
}

/// Stops the question that is running.
#[tauri::command]
async fn stop_question(state: State<'_, AppState>) -> Result<Value, String> {
    api::post(&current(&state)?, "/api/toolbar/close", json!({})).await
}

/// Posts a More-menu action. The path has to be one of the toolbar routes.
#[tauri::command]
async fn toolbar_post(
    state: State<'_, AppState>,
    path: String,
    body: Value,
) -> Result<Value, String> {
    if !path.starts_with("/api/toolbar/") {
        return Err("Unknown toolbar action".to_string());
    }
    api::post(&current(&state)?, &path, body).await
}

pub fn run() {
    tauri::Builder::default()
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            pair,
            unpair,
            restore_pairing,
            remembered_server,
            session_status,
            current_slide,
            push_current,
            push_question,
            stop_question,
            toolbar_post
        ])
        .run(tauri::generate_context!())
        .expect("the toolbar window could not start");
}
