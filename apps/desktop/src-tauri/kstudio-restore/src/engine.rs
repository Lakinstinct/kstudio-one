//! Sessions, execution providers and the restore call itself.

use anyhow::{anyhow, Context, Result};

use ndarray::{Array4, ArrayViewD};
use ort::ep;
use ort::session::Session;
use ort::value::Tensor;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::time::Instant;

use crate::models::{self, ModelKind, ModelSpec};
use crate::tiling;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum EpKind {
    Cuda,
    DirectML,
    Cpu,
}

impl EpKind {
    pub fn as_str(self) -> &'static str {
        match self {
            EpKind::Cuda => "cuda",
            EpKind::DirectML => "directml",
            EpKind::Cpu => "cpu",
        }
    }
    /// What the user sees when a path cannot run here. Never an error dialog,
    /// never a silent fallback: the harness prints this and moves on.
    pub fn unavailable_note(self) -> &'static str {
        match self {
            EpKind::Cuda => "not available here: no CUDA-capable NVIDIA device or onnxruntime CUDA provider",
            EpKind::DirectML => "not available here: no DirectX 12 device or the DirectML provider is missing",
            EpKind::Cpu => "not available here: CPU provider missing from the runtime (this should never happen)",
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct Probe {
    pub kind: EpKind,
    pub available: bool,
    pub detail: String,
    pub gpu: Option<String>,
    pub driver: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RestoreOptions {
    /// Pixels per side of one tile. 512 is a comfortable default for 4 GB.
    pub tile: u32,
    /// Overlap between tiles, in source pixels.
    pub overlap: u32,
    /// Face engine id, or None to let the ladder choose.
    pub face_model: Option<String>,
    /// Picture model id, or None to let the ladder choose.
    pub picture_model: Option<String>,
    /// Free device memory the caller believes it has, in MB.
    pub budget_mb: u32,
    /// 0.0..=1.0 fidelity for CodeFormer. Ignored by the other engines.
    pub fidelity: f32,
}

impl Default for RestoreOptions {
    fn default() -> Self {
        Self { tile: 512, overlap: 64, face_model: None, picture_model: None, budget_mb: 2048, fidelity: 0.7 }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct StageReport {
    pub stage: String,
    pub model: String,
    pub seconds: f64,
    pub tiles: usize,
    pub faces: usize,
    pub peak_vram_mb: Option<f64>,
    pub vram_method: String,
    pub why: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct RestoreOutcome {
    pub out_path: PathBuf,
    pub width: u32,
    pub height: u32,
    pub stages: Vec<StageReport>,
    pub provider: String,
}

pub struct Engine {
    env: ort::environment::Environment,
    model_dir: PathBuf,
    provider: EpKind,
}

impl Engine {
    /// `dylib` is the onnxruntime library shipped next to the exe. Point it at
    /// `onnxruntime.dll` (DirectML build) on Windows so the app never depends
    /// on a system-wide install.
    pub fn new(dylib: Option<&Path>, model_dir: PathBuf, provider: EpKind) -> Result<Self> {
        if let Some(p) = dylib {
            ort::init_from(p).context("loading onnxruntime")?;
        }
        let env = ort::init().with_name("kstudio-restore").build().context("building ort environment")?;
        Ok(Self { env, model_dir, provider })
    }

    pub fn provider(&self) -> EpKind {
        self.provider
    }

    fn builder(&self, provider: EpKind) -> Result<ort::session::builder::SessionBuilder> {
        let b = Session::builder(&self.env).map_err(|e| anyhow!("{e}"))?;
        let b = match provider {
            EpKind::Cuda => b.with_execution_providers([ep::CUDA::default().build()]),
            EpKind::DirectML => b.with_execution_providers([ep::DirectML::default().build()]),
            EpKind::Cpu => b.with_execution_providers([ep::CPU::default().build()]),
        }
        .map_err(|e| anyhow!("{e}"))?;
        let b = b.with_intra_threads(num_threads()).map_err(|e| anyhow!("{e}"))?;
        Ok(b)
    }

    fn session(&self, spec: &ModelSpec) -> Result<Session> {
        self.session_file(spec.file)
    }

    fn session_file(&self, file: &str) -> Result<Session> {
        let path = self.model_dir.join(file);
        if !path.exists() {
            return Err(anyhow!("model {file} is not downloaded yet; call download::ensure first"));
        }
        self.builder(self.provider)?
            .commit_from_file(&path)
            .map_err(|e| anyhow!("loading {file}: {e}"))
    }

    /// Try to create a session on each provider with the smallest model we
    /// have. A provider that cannot register an EP fails here rather than
    /// half way through a photo.
    pub fn probe(&self, spec: &ModelSpec) -> Vec<Probe> {
        let mut out = Vec::new();
        for kind in [EpKind::Cuda, EpKind::DirectML, EpKind::Cpu] {
            let res = self
                .model_dir
                .join(spec.file)
                .exists()
                .then(|| self.builder(kind).and_then(|mut b| b.commit_from_file(self.model_dir.join(spec.file)).map_err(|e| anyhow!("{e}"))));
            match res {
                Some(Ok(_)) => out.push(Probe {
                    kind,
                    available: true,
                    detail: format!("{} provider registered", kind.as_str()),
                    gpu: crate::vram::gpu_name(kind),
                    driver: crate::vram::driver_version(kind),
                }),
                Some(Err(e)) => out.push(Probe {
                    kind,
                    available: false,
                    detail: format!("{}: {e}", kind.unavailable_note()),
                    gpu: None,
                    driver: None,
                }),
                None => out.push(Probe {
                    kind,
                    available: false,
                    detail: "no probe model on disk".into(),
                    gpu: None,
                    driver: None,
                }),
            }
        }
        out
    }

    /// Run the whole restoration on one file.
    pub fn restore(&self, input: &Path, output: &Path, opts: &RestoreOptions) -> Result<RestoreOutcome> {
        let img = image::open(input).context("reading input")?.to_rgb8();
        let (w, h) = img.dimensions();

        let (pic, why) = models::pick_picture(opts.budget_mb, opts.picture_model.as_deref());
        let mut stages = Vec::new();

        let mut session = self.session(pic)?;
        let sampler = crate::vram::Sampler::start(self.provider);
        let t0 = Instant::now();
        let up = self.upscale(&mut session, &img, pic.scale, opts)?;
        let seconds = t0.elapsed().as_secs_f64();
        let (peak, method) = sampler.stop();
        stages.push(StageReport {
            stage: "upscale".into(),
            model: pic.id.into(),
            seconds,
            tiles: tiling::plan(w, h, opts.tile, opts.overlap).len(),
            faces: 0,
            peak_vram_mb: peak,
            vram_method: method,
            why,
        });

        let (uw, uh) = up.dimensions();
        let mut out = up;

        let (face_model, face_why) = models::pick_face(opts.budget_mb, opts.face_model.as_deref());
        if face_model.kind == ModelKind::Face {
            let mut det = self.session_file("yunet.onnx")?;
            let mut fs = self.session(face_model)?;
            let sampler = crate::vram::Sampler::start(self.provider);
            let t0 = Instant::now();
            let n = crate::face::restore_faces(&mut det, &mut fs, &mut out, opts.fidelity)?;
            let seconds = t0.elapsed().as_secs_f64();
            let (peak, method) = sampler.stop();
            stages.push(StageReport {
                stage: "face".into(),
                model: face_model.id.into(),
                seconds,
                tiles: 0,
                faces: n,
                peak_vram_mb: peak,
                vram_method: method,
                why: face_why,
            });
        }

        out.save(output).context("writing output")?;
        Ok(RestoreOutcome {
            out_path: output.to_path_buf(),
            width: uw,
            height: uh,
            stages,
            provider: self.provider.as_str().into(),
        })
    }

    fn upscale(
        &self,
        session: &mut Session,
        img: &image::RgbImage,
        scale: u32,
        opts: &RestoreOptions,
    ) -> Result<image::RgbImage> {
        let (w, h) = img.dimensions();
        let mut acc = vec![0f32; (w * scale * h * scale * 3) as usize];
        let mut wsum = vec![0f32; (w * scale * h * scale) as usize];
        for t in tiling::plan(w, h, opts.tile, opts.overlap) {
            let patch = crop_padded(img, t.x, t.y, t.w, t.h, opts.tile);
            let input = to_nchw(&patch, opts.tile);
            let tensor = Tensor::from_array(input).map_err(|e| anyhow!("{e}"))?;
            let outputs = session.run(ort::inputs!["input" => tensor]).map_err(|e| anyhow!("{e}"))?;
            let arr: ArrayViewD<f32> = outputs[0].try_extract_array().map_err(|e| anyhow!("{e}"))?;
            let tile_out = arr.shape()[3] as u32;
            let feather = tiling::feather(t.w * scale, t.h * scale, opts.overlap, scale);
            for row in 0u32..(t.h * scale) {
                for col in 0u32..(t.w * scale) {
                    let oy = t.y * scale + row;
                    let ox = t.x * scale + col;
                    let f = feather[(row * t.w * scale + col) as usize];
                    for c in 0..3 {
                        let v = arr[[0, c as usize, row as usize, col as usize]].clamp(0.0, 1.0);
                        let idx = ((oy * w * scale + ox) * 3 + c as u32) as usize;
                        acc[idx] += v * f;
                    }
                    wsum[(oy * w * scale + ox) as usize] += f;
                }
            }
            let _ = tile_out;
        }
        let mut out = image::RgbImage::new(w * scale, h * scale);
        for (i, px) in out.pixels_mut().enumerate() {
            let s = wsum[i].max(1e-6);
            *px = image::Rgb([
                (acc[i * 3] / s * 255.0) as u8,
                (acc[i * 3 + 1] / s * 255.0) as u8,
                (acc[i * 3 + 2] / s * 255.0) as u8,
            ]);
        }
        Ok(out)
    }
}

fn num_threads() -> usize {
    std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4).min(8)
}

fn crop_padded(img: &image::RgbImage, x: u32, y: u32, w: u32, h: u32, tile: u32) -> image::RgbImage {
    let mut out = image::RgbImage::new(tile, tile);
    for row in 0..tile {
        for col in 0..tile {
            let sx = x + col.min(w - 1);
            let sy = y + row.min(h - 1);
            out.put_pixel(col, row, *img.get_pixel(sx, sy));
        }
    }
    out
}

fn to_nchw(img: &image::RgbImage, tile: u32) -> Array4<f32> {
    let mut a = Array4::<f32>::zeros((1, 3, tile as usize, tile as usize));
    for (x, y, p) in img.enumerate_pixels() {
        for c in 0..3 {
            a[[0, c as usize, y as usize, x as usize]] = p.0[c] as f32 / 255.0;
        }
    }
    a
}
