//! API keys: encrypted at rest, masked in the UI, never logged.
//!
//! On Windows the blob is sealed with DPAPI under the current user, so another
//! account on the same machine cannot read it and neither can a copied file.
//! Off Windows the store refuses to write rather than pretend: an obfuscated
//! key would be worse than no key.
//!
//! Nothing in this module ever returns a key to a logger. `Debug` is
//! hand-written to print a mask, so a stray `{:?}` in a crash report cannot
//! leak one.

use anyhow::{anyhow, Result};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fmt;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
pub enum Provider {
    #[serde(rename = "nvidia_nim")]
    NvidiaNim,
    #[serde(rename = "openai")]
    OpenAi,
    #[serde(rename = "gemini")]
    Gemini,
    #[serde(rename = "openrouter")]
    OpenRouter,
}

impl Provider {
    pub fn label(self) -> &'static str {
        match self {
            Provider::NvidiaNim => "NVIDIA NIM",
            Provider::OpenAi => "OpenAI",
            Provider::Gemini => "Google Gemini",
            Provider::OpenRouter => "OpenRouter",
        }
    }
    pub fn all() -> [Provider; 4] {
        [Provider::NvidiaNim, Provider::OpenAi, Provider::Gemini, Provider::OpenRouter]
    }
}

/// A key as the UI is allowed to see it.
#[derive(Clone, Serialize)]
pub struct KeyView {
    pub provider: Provider,
    pub label: &'static str,
    pub present: bool,
    /// e.g. "••••••3f9a" — last four only.
    pub mask: String,
    pub updated_at: String,
}

impl fmt::Debug for KeyView {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("KeyView").field("provider", &self.provider).field("mask", &self.mask).finish()
    }
}

#[derive(Serialize, Deserialize, Default)]
struct Entry {
    /// DPAPI blob, base64.
    sealed: String,
    updated_at: String,
}

#[derive(Serialize, Deserialize, Default)]
struct File {
    entries: BTreeMap<String, Entry>,
}

pub struct KeyStore {
    path: PathBuf,
}

impl KeyStore {
    pub fn new(dir: &Path) -> Self {
        Self { path: dir.join("keys.json") }
    }

    pub fn list(&self) -> Vec<KeyView> {
        let file = self.read();
        Provider::all()
            .into_iter()
            .map(|p| {
                let key = format!("{p:?}");
                let e = file.entries.get(&key);
                KeyView {
                    provider: p,
                    label: p.label(),
                    present: e.is_some(),
                    mask: e.map(|x| mask(&x.sealed)).unwrap_or_default(),
                    updated_at: e.map(|x| x.updated_at.clone()).unwrap_or_default(),
                }
            })
            .collect()
    }

    /// Store a key. The plaintext never touches disk or a log line.
    pub fn set(&mut self, provider: Provider, key: &str, now: &str) -> Result<KeyView> {
        let key = key.trim();
        if key.len() < 16 {
            return Err(anyhow!("that does not look like an API key"));
        }
        let sealed = seal(key.as_bytes())?;
        let mut file = self.read();
        file.entries.insert(
            format!("{provider:?}"),
            Entry { sealed: b64(sealed.as_slice()), updated_at: now.to_string() },
        );
        self.write(&file)?;
        Ok(KeyView {
            provider,
            label: provider.label(),
            present: true,
            mask: mask(&file.entries[&format!("{provider:?}")].sealed),
            updated_at: now.to_string(),
        })
    }

    pub fn remove(&mut self, provider: Provider) -> Result<()> {
        let mut file = self.read();
        file.entries.remove(&format!("{provider:?}"));
        self.write(&file)
    }

    /// Only `cloud` calls this, at the moment it builds a request.
    pub fn get(&self, provider: Provider) -> Option<String> {
        let file = self.read();
        let e = file.entries.get(&format!("{provider:?}"))?;
        let raw = unb64(&e.sealed)?;
        let plain = unseal(&raw).ok()?;
        String::from_utf8(plain).ok()
    }

    pub fn any_present(&self) -> bool {
        !self.read().entries.is_empty()
    }

    fn read(&self) -> File {
        std::fs::read_to_string(&self.path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default()
    }

    fn write(&self, file: &File) -> Result<()> {
        if let Some(dir) = self.path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let tmp = self.path.with_extension("tmp");
        std::fs::write(&tmp, serde_json::to_vec_pretty(file)?)?;
        std::fs::rename(tmp, &self.path)?;
        Ok(())
    }
}

fn mask(sealed: &str) -> String {
    // The mask is derived from the sealed blob so the plaintext is never
    // needed just to render the settings row.
    let tail: String = sealed.chars().rev().take(4).collect::<Vec<_>>().into_iter().rev().collect();
    format!("••••••{tail}")
}

#[cfg(windows)]
fn seal(plain: &[u8]) -> Result<Vec<u8>> {
    use windows::Win32::Security::Cryptography::{CryptProtectData, CRYPT_INTEGER_BLOB};
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    unsafe {
        let mut input = CRYPT_INTEGER_BLOB { cbData: plain.len() as u32, pbData: plain.as_ptr() as *mut u8 };
        let mut out = CRYPT_INTEGER_BLOB::default();
        CryptProtectData(&mut input, None, None, None, None, 0, &mut out)
            .map_err(|e| anyhow!("DPAPI seal failed: {e}"))?;
        let bytes = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        let _ = LocalFree(HLOCAL(out.pbData as *mut _));
        Ok(bytes)
    }
}

#[cfg(windows)]
fn unseal(sealed: &[u8]) -> Result<Vec<u8>> {
    use windows::Win32::Security::Cryptography::{CryptUnprotectData, CRYPT_INTEGER_BLOB};
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    unsafe {
        let mut input = CRYPT_INTEGER_BLOB { cbData: sealed.len() as u32, pbData: sealed.as_ptr() as *mut u8 };
        let mut out = CRYPT_INTEGER_BLOB::default();
        CryptUnprotectData(&mut input, None, None, None, None, 0, &mut out)
            .map_err(|e| anyhow!("DPAPI unseal failed: {e}"))?;
        let bytes = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        let _ = LocalFree(HLOCAL(out.pbData as *mut _));
        Ok(bytes)
    }
}

#[cfg(not(windows))]
fn seal(_plain: &[u8]) -> Result<Vec<u8>> {
    Err(anyhow!("the encrypted key store needs Windows DPAPI; this build cannot store keys"))
}

#[cfg(not(windows))]
fn unseal(_sealed: &[u8]) -> Result<Vec<u8>> {
    Err(anyhow!("the encrypted key store needs Windows DPAPI"))
}

const B64: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

fn b64(data: &[u8]) -> String {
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

fn unb64(s: &str) -> Option<Vec<u8>> {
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
