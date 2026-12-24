//! verify-restore — the standalone form of the harness in `kstudio_restore::verify`.
//!
//! The app answers `--verify-restore` with the same code, so a report from this binary and a
//! report from the app come from one implementation. This binary stays for CI and for a machine
//! with no app installed.
//!
//!   verify-restore --models C:\...\models --image photo.jpg --out report

fn main() {
    kstudio_restore::verify_entry();
}
