use std::sync::{Arc, Mutex};

use tauri::{AppHandle, Manager, WebviewWindow};

use crate::store::{Store, UI_ZOOM};

pub const LEVELS: &[f64] = &[0.75, 0.85, 0.9, 1.0, 1.1, 1.25, 1.4, 1.5];
pub const DEFAULT: f64 = 1.0;
pub(super) const MIN: f64 = LEVELS[0];
pub(super) const MAX: f64 = LEVELS[LEVELS.len() - 1];
pub(super) const EPSILON: f64 = 1e-6;

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ZoomAction {
    In,
    Out,
    Reset,
}

pub struct ZoomState(Mutex<f64>);

impl Default for ZoomState {
    fn default() -> Self {
        Self(Mutex::new(DEFAULT))
    }
}

pub fn clamp(level: f64) -> f64 {
    if level.is_finite() {
        level.clamp(MIN, MAX)
    } else {
        DEFAULT
    }
}

pub fn next_level(current: f64, action: ZoomAction) -> f64 {
    let current = clamp(current);
    match action {
        ZoomAction::In => LEVELS
            .iter()
            .copied()
            .find(|level| *level > current + EPSILON)
            .unwrap_or(MAX),
        ZoomAction::Out => LEVELS
            .iter()
            .rev()
            .copied()
            .find(|level| *level < current - EPSILON)
            .unwrap_or(MIN),
        ZoomAction::Reset => DEFAULT,
    }
}

fn stored_level(value: Option<&str>) -> f64 {
    value
        .and_then(|value| value.parse().ok())
        .map_or(DEFAULT, clamp)
}

pub fn apply_to_window(window: &WebviewWindow, level: f64) {
    if let Err(error) = window.set_zoom(level) {
        crate::diag::log::log(
            "WARN",
            "zoom",
            &format!(
                "could not apply window zoom ({})",
                crate::diag::log::kind(&error)
            ),
        );
    }
}

fn apply_to_app(app: &AppHandle, level: f64) {
    for window in app.webview_windows().values() {
        apply_to_window(window, level);
    }
    super::menu::sync_zoom_state(app, level);
}

pub fn restore(app: &AppHandle, store: &Store) {
    let value = match store.get_setting(UI_ZOOM) {
        Ok(value) => value,
        Err(error) => {
            crate::diag::log::log(
                "WARN",
                "zoom",
                &format!(
                    "could not read saved zoom ({})",
                    crate::diag::log::kind(&error)
                ),
            );
            None
        }
    };
    let level = stored_level(value.as_deref());
    let state = app.state::<ZoomState>();
    *state.0.lock().unwrap_or_else(|poison| poison.into_inner()) = level;
    apply_to_app(app, level);
}

pub fn apply_current(app: &AppHandle, window: &WebviewWindow) {
    let state = app.state::<ZoomState>();
    let level = *state.0.lock().unwrap_or_else(|poison| poison.into_inner());
    apply_to_window(window, level);
}

pub fn adjust(app: &AppHandle, action: ZoomAction) -> Result<f64, String> {
    let state = app.state::<ZoomState>();
    let level = {
        let mut current = state.0.lock().unwrap_or_else(|poison| poison.into_inner());
        let level = next_level(*current, action);
        *current = level;
        if let Some(store) = app.try_state::<Arc<Store>>() {
            if let Err(error) = store.set_setting(UI_ZOOM, &format!("{level:.2}")) {
                crate::diag::log::log(
                    "WARN",
                    "zoom",
                    &format!("could not save zoom ({})", crate::diag::log::kind(&error)),
                );
            }
        }
        level
    };
    apply_to_app(app, level);
    Ok(level)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn steps_in_both_directions_and_stops_at_bounds() {
        for (index, &level) in LEVELS.iter().enumerate() {
            let higher = LEVELS.get(index + 1).copied().unwrap_or(level);
            let lower = LEVELS[index.saturating_sub(1)];
            assert_eq!(next_level(level, ZoomAction::In), higher);
            assert_eq!(next_level(level, ZoomAction::Out), lower);
            assert_eq!(next_level(level, ZoomAction::Reset), DEFAULT);
            assert_eq!(next_level(level - 1e-7, ZoomAction::In), higher);
            assert_eq!(next_level(level + 1e-7, ZoomAction::Out), lower);
        }
        assert_eq!(next_level(1.2, ZoomAction::In), 1.25);
        assert_eq!(next_level(1.2, ZoomAction::Out), 1.1);
    }

    #[test]
    fn clamps_stored_zoom_and_defaults_invalid_values() {
        assert_eq!(clamp(-1.0), 0.75);
        assert_eq!(clamp(10.0), 1.5);
        assert_eq!(stored_level(Some("1.20")), 1.2);
        assert_eq!(stored_level(Some("2")), 1.5);
        for value in [
            None,
            Some(""),
            Some("invalid"),
            Some("NaN"),
            Some("inf"),
            Some("-inf"),
        ] {
            assert_eq!(stored_level(value), DEFAULT);
        }
    }
}
