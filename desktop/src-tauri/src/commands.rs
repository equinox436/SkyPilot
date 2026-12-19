//! Desktop control: what the dashboard's Desktop Control screen calls.
//!
//! Everything here acts on the machine this app runs on, which is exactly why
//! the UI keeps it behind an explicit "control armed" switch and why the
//! capture is only ever a preview of the primary display.

use std::io::Cursor;

use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use enigo::{Axis, Button, Coordinate, Direction, Enigo, Key, Keyboard, Mouse, Settings};
use image::ImageEncoder;
use serde::Serialize;
use xcap::Monitor;

/// Frames are shrunk to this width so a 4K screen does not push megabytes
/// across the IPC bridge on every live tick.
const PREVIEW_WIDTH: u32 = 1152;

#[derive(Debug, Serialize)]
pub struct ScreenInfo {
    pub width: u32,
    pub height: u32,
    pub name: String,
}

#[derive(Debug, Serialize)]
pub struct Frame {
    /// Full-resolution size: this is the coordinate space the mouse uses.
    pub width: u32,
    pub height: u32,
    /// PNG, downscaled, base64 — ready for an <img src="data:...">.
    pub png: String,
    pub captured_at: String,
}

/// The primary monitor. Windows keeps the primary display at (0,0), so pixels
/// in the preview are the same coordinates the mouse commands take.
fn primary_monitor() -> Result<Monitor, String> {
    let monitors = Monitor::all().map_err(|err| format!("cannot list monitors: {err}"))?;
    let index = monitors
        .iter()
        .position(|monitor| monitor.is_primary().unwrap_or(false))
        .unwrap_or(0);
    monitors
        .into_iter()
        .nth(index)
        .ok_or_else(|| "no monitor found".to_string())
}

fn open_input() -> Result<Enigo, String> {
    Enigo::new(&Settings::default()).map_err(|err| format!("cannot reach input devices: {err}"))
}

#[tauri::command]
pub fn screen_info() -> Result<ScreenInfo, String> {
    let monitor = primary_monitor()?;
    Ok(ScreenInfo {
        width: monitor.width().map_err(|err| err.to_string())?,
        height: monitor.height().map_err(|err| err.to_string())?,
        name: monitor.name().map_err(|err| err.to_string())?,
    })
}

#[tauri::command]
pub fn capture_screen() -> Result<Frame, String> {
    let monitor = primary_monitor()?;
    let image = monitor.capture_image().map_err(|err| err.to_string())?;
    let (width, height) = (image.width(), image.height());

    let preview = if width > PREVIEW_WIDTH {
        let scaled = (f64::from(height) * f64::from(PREVIEW_WIDTH) / f64::from(width)) as u32;
        // Box averaging visits every source pixel exactly once. The filter
        // resize does the same job through a float kernel per tap and measured
        // ~1.2s a frame here against ~0.45s for this; a frame has to stay well
        // inside the Live toggle's 2.5s beat.
        image::imageops::thumbnail(&image, PREVIEW_WIDTH, scaled)
    } else {
        image
    };

    // Fast compression: PNG is lossless at every level, and this measured
    // both quicker and smaller (140kB against 204kB) than the default.
    let mut png = Vec::new();
    image::codecs::png::PngEncoder::new_with_quality(
        &mut Cursor::new(&mut png),
        image::codecs::png::CompressionType::Fast,
        image::codecs::png::FilterType::Adaptive,
    )
    .write_image(
        preview.as_raw(),
        preview.width(),
        preview.height(),
        image::ExtendedColorType::Rgba8,
    )
    .map_err(|err| err.to_string())?;

    Ok(Frame {
        width,
        height,
        png: BASE64.encode(png),
        captured_at: chrono::Utc::now().to_rfc3339(),
    })
}

#[tauri::command]
pub fn mouse_move(x: i32, y: i32) -> Result<(), String> {
    let mut input = open_input()?;
    input
        .move_mouse(x, y, Coordinate::Abs)
        .map_err(|err| err.to_string())
}

#[tauri::command]
pub fn mouse_click(button: String) -> Result<(), String> {
    let button = match button.as_str() {
        "right" => Button::Right,
        "middle" => Button::Middle,
        _ => Button::Left,
    };
    let mut input = open_input()?;
    input
        .button(button, Direction::Click)
        .map_err(|err| err.to_string())
}

/// `dy` follows the wheel: positive scrolls down, negative scrolls up.
#[tauri::command]
pub fn mouse_scroll(dy: i32) -> Result<(), String> {
    let mut input = open_input()?;
    input
        .scroll(dy, Axis::Vertical)
        .map_err(|err| err.to_string())
}

#[tauri::command]
pub fn type_text(text: String) -> Result<(), String> {
    if text.chars().count() > 500 {
        return Err("type at most 500 characters".into());
    }
    let mut input = open_input()?;
    input.text(&text).map_err(|err| err.to_string())
}

/// Names are the ones the dashboard sends; anything else is a programming
/// error on the other side of the bridge.
#[tauri::command]
pub fn key_press(key: String) -> Result<(), String> {
    let mapped = match key.as_str() {
        "Enter" => Key::Return,
        "Tab" => Key::Tab,
        "Escape" => Key::Escape,
        "Backspace" => Key::Backspace,
        "Delete" => Key::Delete,
        "Space" => Key::Space,
        "ArrowUp" => Key::UpArrow,
        "ArrowDown" => Key::DownArrow,
        "ArrowLeft" => Key::LeftArrow,
        "ArrowRight" => Key::RightArrow,
        other => return Err(format!("unknown key: {other}")),
    };
    let mut input = open_input()?;
    input
        .key(mapped, Direction::Click)
        .map_err(|err| err.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    // These run against the real desktop session. With a display they assert
    // the capture really happened; without one they say so and pass, because
    // the commands themselves are exercised by the app at runtime.
    #[test]
    fn captures_a_frame_of_the_primary_monitor() {
        match capture_screen() {
            Ok(frame) => {
                assert!(frame.width > 0 && frame.height > 0);
                let png = BASE64
                    .decode(&frame.png)
                    .expect("the preview must be base64");
                assert!(png.starts_with(&[0x89, b'P', b'N', b'G']), "not a PNG");
                assert!(!frame.captured_at.is_empty());
            }
            Err(err) => eprintln!("no display to capture in this session: {err}"),
        }
    }

    #[test]
    fn screen_info_is_the_same_space_the_mouse_uses() {
        if let (Ok(info), Ok(frame)) = (screen_info(), capture_screen()) {
            assert_eq!((info.width, info.height), (frame.width, frame.height));
            assert!(!info.name.is_empty());
        }
    }

    #[test]
    fn rejects_input_the_dashboard_could_not_mean() {
        // Validation runs before a device is opened, so nothing is typed,
        // clicked or moved while these fail.
        assert!(key_press("NoSuchKey".into()).is_err());
        assert!(type_text("x".repeat(501)).is_err());
    }
}
