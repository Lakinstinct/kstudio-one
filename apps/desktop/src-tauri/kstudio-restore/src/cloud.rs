//! The optional cloud path.
//!
//! Off by default. Four providers behind one interface, because they are the
//! same shape: a bearer key, a JSON body, a picture in and a picture out. The
//! differences that matter live in `Provider`.
//!
//! Nothing here invents an endpoint. Each provider's base URL is the one its
//! own documentation publishes, and the model id is chosen at run time from
//! the list that key can actually reach (`models()`), so a key that cannot run
//! a model never appears to be able to.

use anyhow::{anyhow, Result};
use serde::{Deserialize, Serialize};

use crate::keys::Provider;

/// The host app supplies the transport (Tauri already has one). Keeping HTTP
/// out of this crate means no second TLS stack in the installer.
pub trait Http {
    fn get_json(&self, url: &str, bearer: &str) -> Result<String>;
    fn post_json(&self, url: &str, bearer: &str, body: &str) -> Result<String>;
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CloudModel {
    pub id: String,
    pub provider: Provider,
}

impl Provider {
    pub fn base_url(self) -> &'static str {
        match self {
            Provider::NvidiaNim => "https://integrate.api.nvidia.com/v1",
            Provider::OpenAi => "https://api.openai.com/v1",
            Provider::OpenRouter => "https://openrouter.ai/api/v1",
            Provider::Gemini => "https://generativelanguage.googleapis.com/v1beta",
        }
    }

    /// The sentence shown on screen before anything is uploaded. It has to say
    /// what leaves the machine, in plain words, every time.
    pub fn disclosure(self) -> String {
        format!(
            "Cloud restore is on. The photo you pick is uploaded to {} and processed on their servers, \
             then the result is downloaded back. The file leaves this machine. Local models stay on \
             your PC and send nothing.",
            self.label()
        )
    }
}

/// What a key can actually run. `GET /models` for the OpenAI-shaped providers,
/// `GET /models?key=` for Gemini.
pub fn models(http: &dyn Http, provider: Provider, key: &str) -> Result<Vec<CloudModel>> {
    let url = match provider {
        Provider::Gemini => format!("{}/models?key={}", provider.base_url(), key),
        _ => format!("{}/models", provider.base_url()),
    };
    let body = http.get_json(&url, key)?;
    let v: serde_json::Value = serde_json::from_str(&body)?;
    let arr = v.get("data").or_else(|| v.get("models")).and_then(|d| d.as_array()).ok_or_else(|| anyhow!("unexpected model list"))?;
    let mut out = Vec::new();
    for m in arr {
        let id = m.get("id").or_else(|| m.get("name")).and_then(|i| i.as_str()).unwrap_or_default();
        if id.is_empty() {
            continue;
        }
        // Only models that can take an image are useful to a restore path.
        let text = m.to_string().to_lowercase();
        if text.contains("image") || text.contains("vision") || text.contains("img") || text.contains("vl") {
            out.push(CloudModel { id: id.trim_start_matches("models/").to_string(), provider });
        }
    }
    Ok(out)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CloudRequest {
    pub model: String,
    pub prompt: String,
    pub image_b64: String,
    pub strength: f32,
}

/// Build the request body for an image-to-image restore on this provider.
/// The shapes differ only in the envelope, so there is one builder per
/// envelope and no per-provider copy of the logic.
pub fn body(provider: Provider, req: &CloudRequest) -> Result<String> {
    let json = match provider {
        Provider::Gemini => serde_json::json!({
            "contents": [{
                "parts": [
                    {"text": req.prompt},
                    {"inline_data": {"mime_type": "image/jpeg", "data": req.image_b64}}
                ]
            }]
        }),
        _ => serde_json::json!({
            "model": req.model,
            "prompt": req.prompt,
            "image": req.image_b64,
            "strength": req.strength,
            "response_format": "b64_json",
            "n": 1
        }),
    };
    Ok(serde_json::to_string(&json)?)
}

pub fn endpoint(provider: Provider, model: &str) -> String {
    match provider {
        Provider::Gemini => format!("{}/models/{}:generateContent", provider.base_url(), model),
        Provider::OpenAi | Provider::OpenRouter => format!("{}/images/edits", provider.base_url()),
        Provider::NvidiaNim => format!("{}/genai/{}", provider.base_url(), model),
    }
}

/// Pull the first image out of a provider response, whatever the envelope.
pub fn image_from_response(provider: Provider, body: &str) -> Result<Vec<u8>> {
    let v: serde_json::Value = serde_json::from_str(body)?;
    let b64 = match provider {
        Provider::Gemini => v
            .pointer("/candidates/0/content/parts/0/inlineData/data")
            .or_else(|| v.pointer("/candidates/0/content/parts/0/inline_data/data"))
            .and_then(|x| x.as_str()),
        _ => v.pointer("/data/0/b64_json").and_then(|x| x.as_str()),
    }
    .ok_or_else(|| anyhow!("no image in the response"))?;
    crate::download::decode_b64(b64).ok_or_else(|| anyhow!("image in the response was not valid base64"))
}

pub fn restore(http: &dyn Http, provider: Provider, key: &str, req: &CloudRequest) -> Result<Vec<u8>> {
    let url = endpoint(provider, &req.model);
    let payload = body(provider, req)?;
    let out = http.post_json(&url, key, &payload)?;
    image_from_response(provider, &out)
}
