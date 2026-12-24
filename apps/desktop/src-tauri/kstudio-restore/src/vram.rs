//! Peak memory, measured, never estimated.
//!
//! Three sources, in order of preference for the provider that is running:
//!   * NVIDIA + CUDA  -> `nvidia-smi` sampled while the work runs
//!   * AMD/Intel/NVIDIA + DirectML -> DXGI `QueryVideoMemoryInfo` for this process
//!   * CPU -> the process working set
//!
//! If none of them can be read, the caller gets `None` and must print
//! "not measured". A made-up number is worse than a missing one.

use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::thread::JoinHandle;
use std::time::Duration;

use crate::engine::EpKind;

pub struct Sampler {
    stop: Arc<AtomicBool>,
    peak_kb: Arc<AtomicU64>,
    handle: Option<JoinHandle<()>>,
    method: &'static str,
}

impl Sampler {
    pub fn start(kind: EpKind) -> Self {
        let stop = Arc::new(AtomicBool::new(false));
        let peak = Arc::new(AtomicU64::new(0));
        let method = match kind {
            EpKind::Cuda => "nvidia-smi memory.used",
            EpKind::DirectML => "DXGI QueryVideoMemoryInfo (this process)",
            EpKind::Cpu => "process working set",
        };
        let (s, p) = (stop.clone(), peak.clone());
        let handle = std::thread::spawn(move || {
            while !s.load(Ordering::Relaxed) {
                if let Some(kb) = read_used_kb(kind) {
                    p.fetch_max(kb, Ordering::Relaxed);
                }
                std::thread::sleep(Duration::from_millis(50));
            }
        });
        Self { stop, peak_kb: peak, handle: Some(handle), method }
    }

    /// Returns (peak MB, how it was measured).
    pub fn stop(mut self) -> (Option<f64>, String) {
        self.stop.store(true, Ordering::Relaxed);
        if let Some(h) = self.handle.take() {
            let _ = h.join();
        }
        let kb = self.peak_kb.load(Ordering::Relaxed);
        if kb == 0 {
            (None, format!("{} — not measured", self.method))
        } else {
            (Some(kb as f64 / 1024.0), self.method.to_string())
        }
    }
}

fn read_used_kb(kind: EpKind) -> Option<u64> {
    match kind {
        EpKind::Cuda => nvidia_smi_used_kb(),
        EpKind::DirectML => dxgi_process_used_kb(),
        EpKind::Cpu => process_working_set_kb(),
    }
}

fn nvidia_smi_used_kb() -> Option<u64> {
    let out = Command::new("nvidia-smi")
        .args(["--query-gpu=memory.used", "--format=csv,noheader,nounits"])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let first = text.lines().next()?.trim().parse::<u64>().ok()?;
    Some(first * 1024)
}

pub fn gpu_name(kind: EpKind) -> Option<String> {
    match kind {
        EpKind::Cuda => {
            let out = Command::new("nvidia-smi")
                .args(["--query-gpu=name", "--format=csv,noheader"])
                .output()
                .ok()?;
            Some(String::from_utf8_lossy(&out.stdout).lines().next()?.trim().to_string())
        }
        _ => dxgi_adapter_name(),
    }
}

pub fn driver_version(kind: EpKind) -> Option<String> {
    match kind {
        EpKind::Cuda => {
            let out = Command::new("nvidia-smi")
                .args(["--query-gpu=driver_version", "--format=csv,noheader"])
                .output()
                .ok()?;
            Some(String::from_utf8_lossy(&out.stdout).lines().next()?.trim().to_string())
        }
        _ => dxgi_driver_version(),
    }
}

fn process_working_set_kb() -> Option<u64> {
    #[cfg(windows)]
    {
        use windows::Win32::System::ProcessStatus::{GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS};
        use windows::Win32::System::Threading::GetCurrentProcess;
        unsafe {
            let mut c = PROCESS_MEMORY_COUNTERS::default();
            let ok = GetProcessMemoryInfo(GetCurrentProcess(), &mut c, std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32);
            ok.ok().map(|_| (c.WorkingSetSize / 1024) as u64)
        }
    }
    #[cfg(not(windows))]
    {
        let status = std::fs::read_to_string("/proc/self/status").ok()?;
        let line = status.lines().find(|l| l.starts_with("VmHWM:"))?;
        line.split_whitespace().nth(1)?.parse::<u64>().ok()
    }
}

#[cfg(windows)]
fn dxgi_process_used_kb() -> Option<u64> {
    use windows::core::Interface;
    use windows::Win32::Graphics::Dxgi::{CreateDXGIFactory1, IDXGIAdapter3, IDXGIFactory1, DXGI_MEMORY_SEGMENT_GROUP_LOCAL};
    unsafe {
        let factory: IDXGIFactory1 = CreateDXGIFactory1().ok()?;
        let adapter = factory.EnumAdapters1(0).ok()?;
        let adapter3: IDXGIAdapter3 = adapter.cast().ok()?;
        let mut info = Default::default();
        adapter3.QueryVideoMemoryInfo(0, DXGI_MEMORY_SEGMENT_GROUP_LOCAL, &mut info).ok()?;
        Some(info.CurrentUsage / 1024)
    }
}

#[cfg(not(windows))]
fn dxgi_process_used_kb() -> Option<u64> {
    None
}

#[cfg(windows)]
fn dxgi_adapter_name() -> Option<String> {
    use windows::Win32::Graphics::Dxgi::{CreateDXGIFactory1, IDXGIFactory1};
    unsafe {
        let factory: IDXGIFactory1 = CreateDXGIFactory1().ok()?;
        let adapter = factory.EnumAdapters1(0).ok()?;
        let desc = adapter.GetDesc1().ok()?;
        let end = desc.Description.iter().position(|c| *c == 0).unwrap_or(desc.Description.len());
        Some(String::from_utf16_lossy(&desc.Description[..end]))
    }
}

#[cfg(not(windows))]
fn dxgi_adapter_name() -> Option<String> {
    None
}

#[cfg(windows)]
fn dxgi_driver_version() -> Option<String> {
    use windows::core::Interface;
    use windows::Win32::Graphics::Dxgi::{CreateDXGIFactory1, IDXGIFactory1};
    unsafe {
        let factory: IDXGIFactory1 = CreateDXGIFactory1().ok()?;
        let adapter = factory.EnumAdapters1(0).ok()?;
        let desc = adapter.GetDesc1().ok()?;
        Some(format!("{:04x}", desc.VendorId))
    }
}

#[cfg(not(windows))]
fn dxgi_driver_version() -> Option<String> {
    None
}
