//! Runs a helper program with a hard time limit, so a stuck PowerPoint cannot freeze the toolbar.
//! Linux has no PowerPoint bridge, so this file is unused there.

#![cfg_attr(not(any(target_os = "macos", target_os = "windows")), allow(dead_code))]

use std::io::Read;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

pub enum Outcome {
    Finished(String),
    TimedOut,
    Failed,
}

/// Runs `command`, returning its stdout, or `TimedOut` after `limit` (the child is killed).
pub fn run_with_timeout(mut command: Command, limit: Duration) -> Outcome {
    let Ok(mut child) = command.stdout(Stdio::piped()).stderr(Stdio::null()).spawn() else {
        return Outcome::Failed;
    };
    let started = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if started.elapsed() >= limit => {
                let _ = child.kill();
                let _ = child.wait();
                return Outcome::TimedOut;
            }
            Ok(None) => std::thread::sleep(Duration::from_millis(40)),
            Err(_) => return Outcome::Failed,
        }
    }
    let mut out = String::new();
    match child
        .stdout
        .take()
        .map(|mut pipe| pipe.read_to_string(&mut out))
    {
        Some(Ok(_)) => Outcome::Finished(out),
        _ => Outcome::Failed,
    }
}
