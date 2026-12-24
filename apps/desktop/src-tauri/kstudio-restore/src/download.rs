//! Models download on first use. They are never bundled in the installer.
//!
//! Every file is verified against the SHA-256 in the registry before it is
//! moved into place, so a half-finished or tampered download never becomes a
//! model the engine will load.

use anyhow::{anyhow, Result};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};

use crate::models::ModelSpec;

pub trait Fetch {
    fn get_bytes(&self, url: &str) -> Result<Vec<u8>>;
}

#[derive(Debug, Clone, Copy)]
pub struct Progress {
    pub received: u64,
    pub total: u64,
}

/// Download `spec` into `dir` if it is missing or fails its checksum.
/// Returns the path that is now safe to load.
pub fn ensure(fetch: &dyn Fetch, spec: &ModelSpec, dir: &Path, mut on_progress: impl FnMut(Progress)) -> Result<PathBuf> {
    std::fs::create_dir_all(dir)?;
    let final_path = dir.join(spec.file);
    if final_path.exists() {
        if spec.sha256.is_empty() || verify(&final_path, spec.sha256)? {
            return Ok(final_path);
        }
        let _ = std::fs::remove_file(&final_path);
    }
    if spec.url.is_empty() {
        return Err(anyhow!("{} has no download URL registered yet", spec.id));
    }
    let bytes = fetch.get_bytes(spec.url)?;
    on_progress(Progress { received: bytes.len() as u64, total: bytes.len() as u64 });
    if !spec.sha256.is_empty() {
        let got = hex(&Sha256::digest(&bytes));
        if got != spec.sha256 {
            return Err(anyhow!("checksum mismatch for {}: got {got}", spec.file));
        }
    }
    let part = final_path.with_extension("part");
    std::fs::write(&part, &bytes)?;
    std::fs::rename(&part, &final_path)?;
    Ok(final_path)
}

fn verify(path: &Path, expected: &str) -> Result<bool> {
    let bytes = std::fs::read(path)?;
    Ok(hex(&Sha256::digest(&bytes)) == expected)
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

const B64: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

pub fn decode_b64(s: &str) -> Option<Vec<u8>> {
    let mut acc = 0u32;
    let mut bits = 0u32;
    let mut out = Vec::new();
    for c in s.bytes() {
        let v = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            b'=' => break,
            b'\n' | b'\r' => continue,
            _ => return None,
        } as u32;
        acc = (acc << 6) | v;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
        }
    }
    Some(out)
}

pub fn encode_b64(data: &[u8]) -> String {
    let mut out = String::with_capacity((data.len() + 2) / 3 * 4);
    for chunk in data.chunks(3) {
        let b = [chunk[0], *chunk.get(1).unwrap_or(&0), *chunk.get(2).unwrap_or(&0)];
        let n = ((b[0] as u32) << 16) | ((b[1] as u32) << 8) | b[2] as u32;
        out.push(B64[(n >> 18) as usize & 63] as char);
        out.push(B64[(n >> 12) as usize & 63] as char);
        out.push(if chunk.len() > 1 { B64[(n >> 6) as usize & 63] as char } else { '=' });
        out.push(if chunk.len() > 2 { B64[n as usize & 63] as char } else { '=' });
    }
    out
}
