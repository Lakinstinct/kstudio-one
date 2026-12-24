//! The model registry and the ladder.
//!
//! Every entry carries the licence of the *weights*, checked against the model
//! card that published them, not against the site that redistributed them.
//! `noncommercial: true` entries are compiled out when the `noncommercial`
//! Cargo feature is off.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ModelKind {
    /// Full-picture upscale and denoise.
    Picture,
    /// Face repair on a 512x512 aligned crop.
    Face,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModelSpec {
    pub id: &'static str,
    pub kind: ModelKind,
    /// File name inside the model directory.
    pub file: &'static str,
    pub bytes: u64,
    pub sha256: &'static str,
    /// Where the file is fetched from on first use. Never bundled.
    pub url: &'static str,
    /// Licence of the weights themselves.
    pub licence: &'static str,
    pub noncommercial: bool,
    /// Native output scale for picture models, 1 for face models.
    pub scale: u32,
    /// Square input the model requires, 0 when it is fully dynamic.
    pub fixed_input: u32,
    /// Rough peak working set on a 4 GB card, in MB, at the default tile.
    /// This is the planning number, not a measurement. The harness measures.
    pub vram_class_mb: u32,
    /// 0 is best. The ladder walks upward when the machine cannot take it.
    pub rank: u8,
    pub note: &'static str,
}

pub const ALL: &[ModelSpec] = &[
    ModelSpec {
        id: "real_esrgan_x4plus",
        kind: ModelKind::Picture,
        file: "real_esrgan_x4.onnx",
        bytes: 69_539_503,
        sha256: "afa7fa42eed0315a3d7b2a54e79e4e44a672d3c0889c2828c4f84c9ab91edb0b",
        url: "https://huggingface.co/facefusion/models-3.0.0/resolve/main/real_esrgan_x4.onnx",
        licence: "BSD-3-Clause (Real-ESRGAN, xinntao)",
        noncommercial: false,
        scale: 4,
        fixed_input: 0,
        vram_class_mb: 900,
        rank: 0,
        note: "Default picture model. Detail and texture, 4x.",
    },
    ModelSpec {
        id: "realesr_general_x4v3",
        kind: ModelKind::Picture,
        file: "realesr_general_x4v3.onnx",
        bytes: 0,
        sha256: "",
        url: "https://huggingface.co/facefusion/models-3.0.0/resolve/main/real_esrgan_x4.onnx",
        licence: "BSD-3-Clause (Real-ESRGAN, xinntao)",
        noncommercial: false,
        scale: 4,
        fixed_input: 0,
        vram_class_mb: 320,
        rank: 1,
        note: "Small card or CPU. Cheaper, softer, still 4x. SHA and size filled in by `verify-restore --resolve`.",
    },
    ModelSpec {
        id: "scunet",
        kind: ModelKind::Picture,
        file: "scunet.onnx",
        bytes: 0,
        sha256: "",
        url: "",
        licence: "Apache-2.0 (SCUNet, cszn)",
        noncommercial: false,
        scale: 1,
        fixed_input: 0,
        vram_class_mb: 700,
        rank: 2,
        note: "When the problem is noise or grain, not size. Not wired to a file yet.",
    },
    ModelSpec {
        id: "gfpgan_1.4",
        kind: ModelKind::Face,
        file: "gfpgan_1.4.onnx",
        bytes: 340_299_087,
        sha256: "accc4757b26bdb89b32b4d3500d4f79c9dff97c1dd7c7104bf9dcb95e3311385",
        url: "https://huggingface.co/facefusion/models-3.0.0/resolve/main/gfpgan_1.4.onnx",
        licence: "Apache-2.0 (GFPGAN v1.4, TencentARC)",
        noncommercial: false,
        scale: 1,
        fixed_input: 512,
        vram_class_mb: 1100,
        rank: 0,
        note: "Default face engine. Stays whatever happens to the licence switch.",
    },
    ModelSpec {
        id: "codeformer",
        kind: ModelKind::Face,
        file: "codeformer.onnx",
        bytes: 0,
        sha256: "",
        url: "https://huggingface.co/facefusion/models-3.0.0/resolve/main/codeformer.onnx",
        licence: "NTU S-Lab 1.0 — NON-COMMERCIAL (CodeFormer, sczhou)",
        noncommercial: true,
        scale: 1,
        fixed_input: 512,
        vram_class_mb: 1200,
        rank: 1,
        note: "Harder faces. Fidelity weight 0.7 by default. Non-commercial only.",
    },
    ModelSpec {
        id: "restoreformer_pp",
        kind: ModelKind::Face,
        file: "restoreformer_plus_plus.onnx",
        bytes: 0,
        sha256: "",
        url: "https://huggingface.co/facefusion/models-3.0.0/resolve/main/restoreformer_plus_plus.onnx",
        licence: "NTU S-Lab 1.0 — NON-COMMERCIAL (RestoreFormer++)",
        noncommercial: true,
        scale: 1,
        fixed_input: 512,
        vram_class_mb: 900,
        rank: 2,
        note: "Lighter than CodeFormer when both heavy ones will not fit.",
    },
];

pub fn by_id(id: &str) -> Option<&'static ModelSpec> {
    ALL.iter().find(|m| m.id == id)
}

/// The face ladder in order, filtered to what this build allows.
pub fn face_ladder() -> Vec<&'static ModelSpec> {
    let mut v: Vec<&'static ModelSpec> = ALL
        .iter()
        .filter(|m| m.kind == ModelKind::Face)
        .filter(|m| !m.noncommercial || cfg!(feature = "noncommercial"))
        .collect();
    v.sort_by_key(|m| m.rank);
    v
}

pub fn picture_ladder() -> Vec<&'static ModelSpec> {
    let mut v: Vec<&'static ModelSpec> = ALL
        .iter()
        .filter(|m| m.kind == ModelKind::Picture)
        .filter(|m| m.bytes > 0)
        .collect();
    v.sort_by_key(|m| m.rank);
    v
}

/// Pick the best face model that fits `budget_mb` of free device memory.
/// Returns the model and a sentence explaining the choice, which the UI shows
/// and the log records.
pub fn pick_face(budget_mb: u32, prefer: Option<&str>) -> (&'static ModelSpec, String) {
    let ladder = face_ladder();
    if let Some(id) = prefer {
        if let Some(m) = ladder.iter().find(|m| m.id == id) {
            return (m, format!("You picked {}.", m.id));
        }
    }
    for m in &ladder {
        if m.vram_class_mb <= budget_mb {
            return (m, format!("{} fits the {budget_mb} MB available.", m.id));
        }
    }
    let last = ladder.last().expect("face ladder is never empty");
    (last, format!("Nothing in the ladder fits {budget_mb} MB; using the lightest, {}.", last.id))
}

pub fn pick_picture(budget_mb: u32, prefer: Option<&str>) -> (&'static ModelSpec, String) {
    let ladder = picture_ladder();
    if let Some(id) = prefer {
        if let Some(m) = ladder.iter().find(|m| m.id == id) {
            return (m, format!("You picked {}.", m.id));
        }
    }
    for m in &ladder {
        if m.vram_class_mb <= budget_mb {
            return (m, format!("{} fits the {budget_mb} MB available.", m.id));
        }
    }
    let last = ladder.last().expect("picture ladder is never empty");
    (last, format!("Nothing in the ladder fits {budget_mb} MB; using the lightest, {}.", last.id))
}
