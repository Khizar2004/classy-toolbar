//! Reads the slide PowerPoint's slideshow is showing: SlideID and position.

#[cfg(any(target_os = "macos", target_os = "windows"))]
use crate::process::run_with_timeout;
use crate::process::Outcome;
use serde::Serialize;
#[cfg(any(target_os = "macos", target_os = "windows"))]
use std::process::Command;
use std::time::Duration;

#[cfg_attr(not(any(target_os = "macos", target_os = "windows")), allow(dead_code))]
const LIMIT: Duration = Duration::from_secs(4);

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "state", rename_all = "snake_case")]
pub enum Reading {
    Slide {
        slide_id: u32,
        slide_index: u32,
    },
    NotRunning,
    NoSlideshow,
    /// PowerPoint did not answer in time, usually because a dialog is open.
    NotResponding,
    #[cfg_attr(any(target_os = "macos", target_os = "windows"), allow(dead_code))]
    Unsupported,
}

/// Parses the helper's one-line answer: `<SlideID> <index>`, `NOT_RUNNING` or `NO_SLIDESHOW`.
pub fn parse(output: &str) -> Reading {
    let line = output.trim();
    match line {
        "NOT_RUNNING" => return Reading::NotRunning,
        "NO_SLIDESHOW" => return Reading::NoSlideshow,
        _ => {}
    }
    let mut parts = line.split_whitespace();
    match (
        parts.next().map(str::parse::<u32>),
        parts.next().map(str::parse::<u32>),
        parts.next(),
    ) {
        (Some(Ok(slide_id)), Some(Ok(slide_index)), None)
            if slide_id >= 256 && slide_index >= 1 =>
        {
            Reading::Slide {
                slide_id,
                slide_index,
            }
        }
        _ => Reading::NoSlideshow,
    }
}

#[cfg_attr(not(any(target_os = "macos", target_os = "windows")), allow(dead_code))]
fn from_outcome(outcome: Outcome) -> Reading {
    match outcome {
        Outcome::Finished(out) => parse(&out),
        Outcome::TimedOut => Reading::NotResponding,
        Outcome::Failed => Reading::NotRunning,
    }
}

#[cfg(target_os = "macos")]
const APPLESCRIPT: &str = r#"
if application "Microsoft PowerPoint" is not running then return "NOT_RUNNING"
with timeout of 3 seconds
	tell application "Microsoft PowerPoint"
		if (count of slide show windows) is 0 then return "NO_SLIDESHOW"
		set s to slide of slideshow view of slide show window 1
		return ((slide ID of s) as text) & " " & ((slide index of s) as text)
	end tell
end timeout
"#;

/// macOS: AppleScript against PowerPoint's slide show window. It never launches PowerPoint.
#[cfg(target_os = "macos")]
pub fn read() -> Reading {
    let mut command = Command::new("osascript");
    command.args(["-e", APPLESCRIPT]);
    from_outcome(run_with_timeout(command, LIMIT))
}

#[cfg(target_os = "windows")]
const POWERSHELL: &str = r#"
try { $pp = [Runtime.InteropServices.Marshal]::GetActiveObject('PowerPoint.Application') } catch { 'NOT_RUNNING'; exit }
if ($pp.SlideShowWindows.Count -lt 1) { 'NO_SLIDESHOW'; exit }
$s = $pp.SlideShowWindows.Item(1).View.Slide
"$($s.SlideID) $($s.SlideIndex)"
"#;

/// Windows: COM through Windows PowerShell 5.1 (`GetActiveObject` is missing from PowerShell 7).
#[cfg(target_os = "windows")]
pub fn read() -> Reading {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let mut command = Command::new("powershell.exe");
    command
        .args(["-NoProfile", "-NonInteractive", "-Command", POWERSHELL])
        .creation_flags(CREATE_NO_WINDOW);
    from_outcome(run_with_timeout(command, LIMIT))
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
pub fn read() -> Reading {
    Reading::Unsupported
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_slide_id_and_index() {
        assert_eq!(
            parse("257 4\n"),
            Reading::Slide {
                slide_id: 257,
                slide_index: 4
            }
        );
    }

    #[test]
    fn reads_the_status_words() {
        assert_eq!(parse("NOT_RUNNING\r\n"), Reading::NotRunning);
        assert_eq!(parse("NO_SLIDESHOW"), Reading::NoSlideshow);
    }

    #[test]
    fn treats_anything_else_as_no_slideshow() {
        for bad in ["", "abc", "257", "12 1", "257 0", "257 4 9", "-1 2"] {
            assert_eq!(parse(bad), Reading::NoSlideshow, "{bad:?}");
        }
    }
}
