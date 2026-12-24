// Prevents an extra console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // The verify script (docs/restore-module/verify/verify-restore.ps1) drives the restoration
    // harness through the app itself, so the paths in its report are the app's own.
    if std::env::args().any(|a| a == "--verify-restore") {
        return kstudio_restore::verify_entry();
    }
    kstudio_pro_lib::run()
}
