// Keeps a console window from opening next to the toolbar on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    classy_toolbar_lib::run();
}
