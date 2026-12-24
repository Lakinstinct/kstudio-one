//! Face detection, alignment and paste-back.
//!
//! Detection is YuNet (Apache-2.0, OpenCV Zoo). Alignment is the 5-point FFHQ
//! similarity transform every one of these face models was trained on. The
//! repaired 512 crop is warped back with a feathered mask so the seam does not
//! show on the jaw line.

use anyhow::{anyhow, Result};

use ndarray::Array4;
use ort::session::Session;
use ort::value::Tensor;

/// FFHQ 512 template: two eyes, nose tip, two mouth corners.
const TEMPLATE: [(f32, f32); 5] = [
    (192.98138, 239.94708),
    (318.90277, 240.19360),
    (256.63416, 314.01935),
    (201.26117, 371.41043),
    (313.08905, 371.15118),
];

pub struct Face {
    pub score: f32,
    /// x, y, w, h in image pixels.
    pub rect: (f32, f32, f32, f32),
    pub landmarks: [(f32, f32); 5],
}

pub fn detect(session: &mut Session, img: &image::RgbImage) -> Result<Vec<Face>> {
    let (w, h) = img.dimensions();
    let side = 320u32;
    let mut input = Array4::<f32>::zeros((1, 3, side as usize, side as usize));
    for y in 0..side {
        for x in 0..side {
            let sx = x * w / side;
            let sy = y * h / side;
            let p = img.get_pixel(sx, sy);
            for c in 0..3 {
                input[[0, c, y as usize, x as usize]] = p.0[c] as f32 / 255.0;
            }
        }
    }
    let tensor = Tensor::from_array(input).map_err(|e| anyhow!("{e}"))?;
    let name = session.inputs().first().map(|i| i.name().to_string()).unwrap_or_else(|| "input".to_string());
    let outputs = session.run(ort::inputs![name.as_str() => tensor]).map_err(|e| anyhow!("{e}"))?;

    let sx = w as f32 / side as f32;
    let sy = h as f32 / side as f32;
    let mut faces = Vec::new();
    for stride in [8usize, 16, 32] {
        let grid = side as usize / stride;
        let get = |prefix: &str| -> Option<Vec<f32>> {
            let key = format!("{prefix}_{stride}");
            let v = outputs.iter().find(|(k, _)| *k == key).map(|(_, v)| v)?;
            let arr = v.try_extract_array::<f32>().ok()?;
            Some(arr.iter().copied().collect())
        };
        let (Some(cls), Some(obj), Some(bbox), Some(kps)) =
            (get("cls"), get("obj"), get("bbox"), get("kps"))
        else {
            continue;
        };
        for i in 0..grid {
            for j in 0..grid {
                let idx = i * grid + j;
                let score = (sigmoid(cls[idx]) * sigmoid(obj[idx])).sqrt();
                if score < 0.6 {
                    continue;
                }
                let b = &bbox[idx * 4..idx * 4 + 4];
                let cx = (j as f32 + b[0]) * stride as f32;
                let cy = (i as f32 + b[1]) * stride as f32;
                let bw = b[2].exp() * stride as f32;
                let bh = b[3].exp() * stride as f32;
                let k = &kps[idx * 10..idx * 10 + 10];
                let mut lm = [(0f32, 0f32); 5];
                for n in 0..5 {
                    lm[n] = (
                        (j as f32 + k[n * 2]) * stride as f32 * sx,
                        (i as f32 + k[n * 2 + 1]) * stride as f32 * sy,
                    );
                }
                faces.push(Face {
                    score,
                    rect: ((cx - bw / 2.0) * sx, (cy - bh / 2.0) * sy, bw * sx, bh * sy),
                    landmarks: lm,
                });
            }
        }
    }
    faces.sort_by(|a, b| b.score.total_cmp(&a.score));
    Ok(faces)
}

fn sigmoid(x: f32) -> f32 {
    1.0 / (1.0 + (-x).exp())
}

/// Similarity transform (rotate + uniform scale + shift) from the 5 detected
/// points onto the FFHQ template, as a 2x3 matrix in row-major order.
pub fn similarity(src: &[(f32, f32); 5]) -> [f32; 6] {
    let n = 5.0f32;
    let (mut mx, mut my) = (0.0, 0.0);
    for p in src {
        mx += p.0 / n;
        my += p.1 / n;
    }
    let (mut tx, mut ty) = (0.0, 0.0);
    for p in &TEMPLATE {
        tx += p.0 / n;
        ty += p.1 / n;
    }
    let (mut a, mut b, mut num) = (0.0, 0.0, 0.0);
    for (p, t) in src.iter().zip(TEMPLATE.iter()) {
        let (px, py) = (p.0 - mx, p.1 - my);
        let (qx, qy) = (t.0 - tx, t.1 - ty);
        a += qx * px + qy * py;
        b += qx * py - qy * px;
        num += px * px + py * py;
    }
    let scale = (a * a + b * b).sqrt() / num.max(1e-6);
    let (cos, sin) = (a / (a * a + b * b).sqrt().max(1e-6), b / (a * a + b * b).sqrt().max(1e-6));
    let (c, s) = (scale * cos, scale * sin);
    let ox = tx - (c * mx - s * my);
    let oy = ty - (s * mx + c * my);
    [c, -s, ox, s, c, oy]
}

pub fn apply(m: &[f32; 6], x: f32, y: f32) -> (f32, f32) {
    (m[0] * x + m[1] * y + m[2], m[3] * x + m[4] * y + m[5])
}

pub fn invert(m: &[f32; 6]) -> [f32; 6] {
    let det = m[0] * m[4] - m[1] * m[3];
    let det = if det.abs() < 1e-9 { 1e-9 } else { det };
    let a = m[4] / det;
    let b = -m[1] / det;
    let d = -m[3] / det;
    let e = m[0] / det;
    let c = -(a * m[2] + b * m[5]);
    let f = -(d * m[2] + e * m[5]);
    [a, b, c, d, e, f]
}

/// Warp the 512 restored face back onto the picture, feathered at the edge.
pub fn paste(dst: &mut image::RgbImage, face512: &image::RgbImage, m: &[f32; 6]) {
    let inv = invert(m);
    let (w, h) = dst.dimensions();
    let corners = [apply(&inv, 0.0, 0.0), apply(&inv, 512.0, 0.0), apply(&inv, 0.0, 512.0), apply(&inv, 512.0, 512.0)];
    let x0 = corners.iter().map(|c| c.0).fold(f32::MAX, f32::min).max(0.0) as u32;
    let y0 = corners.iter().map(|c| c.1).fold(f32::MAX, f32::min).max(0.0) as u32;
    let x1 = corners.iter().map(|c| c.0).fold(f32::MIN, f32::max).min(w as f32) as u32;
    let y1 = corners.iter().map(|c| c.1).fold(f32::MIN, f32::max).min(h as f32) as u32;
    for y in y0..y1 {
        for x in x0..x1 {
            let (u, v) = apply(&inv, x as f32, y as f32);
            if !(0.0..512.0).contains(&u) || !(0.0..512.0).contains(&v) {
                continue;
            }
            let p = sample(face512, u, v);
            // feather: fade the last 12% of each edge
            let edge = |t: f32| ((t / 61.4).min((512.0 - t) / 61.4)).clamp(0.0, 1.0);
            let a = edge(u).min(edge(v));
            let dst_px = dst.get_pixel_mut(x, y);
            for c in 0..3 {
                dst_px.0[c] = (dst_px.0[c] as f32 * (1.0 - a) + p.0[c] as f32 * a) as u8;
            }
        }
    }
}

fn sample(img: &image::RgbImage, u: f32, v: f32) -> image::Rgb<u8> {
    let (w, h) = img.dimensions();
    let x = u.clamp(0.0, (w - 1) as f32);
    let y = v.clamp(0.0, (h - 1) as f32);
    let x0 = x.floor() as u32;
    let y0 = y.floor() as u32;
    let x1 = (x0 + 1).min(w - 1);
    let y1 = (y0 + 1).min(h - 1);
    let fx = x - x0 as f32;
    let fy = y - y0 as f32;
    let mut out = [0u8; 3];
    for c in 0..3 {
        let p00 = img.get_pixel(x0, y0).0[c] as f32;
        let p10 = img.get_pixel(x1, y0).0[c] as f32;
        let p01 = img.get_pixel(x0, y1).0[c] as f32;
        let p11 = img.get_pixel(x1, y1).0[c] as f32;
        let top = p00 * (1.0 - fx) + p10 * fx;
        let bot = p01 * (1.0 - fx) + p11 * fx;
        out[c] = (top * (1.0 - fy) + bot * fy).clamp(0.0, 255.0) as u8;
    }
    image::Rgb(out)
}


// --------------------------------------------------------------------------- //
// Colour match
// --------------------------------------------------------------------------- //
// GFPGAN returns a face a shade lighter and pinker than the one it replaced,
// which shows as a step at the jaw. Before the paste we give the repaired face
// the mean and spread of the face it is replacing, in CIELAB, so the tone
// matches while the detail stays.

fn srgb_to_linear(c: f32) -> f32 {
    if c <= 0.04045 { c / 12.92 } else { ((c + 0.055) / 1.055).powf(2.4) }
}

fn linear_to_srgb(c: f32) -> f32 {
    if c <= 0.0031308 { 12.92 * c } else { 1.055 * c.powf(1.0 / 2.4) - 0.055 }
}

fn to_lab(img: &image::RgbImage) -> Vec<[f32; 3]> {
    let (xn, yn, zn) = (0.95047f32, 1.0f32, 1.08883f32);
    img.pixels()
        .map(|p| {
            let r = srgb_to_linear(p.0[0] as f32 / 255.0);
            let g = srgb_to_linear(p.0[1] as f32 / 255.0);
            let b = srgb_to_linear(p.0[2] as f32 / 255.0);
            let x = 0.4124 * r + 0.3576 * g + 0.1805 * b;
            let y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            let z = 0.0193 * r + 0.1192 * g + 0.9505 * b;
            let f = |t: f32| if t > 0.008856 { t.cbrt() } else { 7.787 * t + 16.0 / 116.0 };
            let (fx, fy, fz) = (f(x / xn), f(y / yn), f(z / zn));
            [116.0 * fy - 16.0, 500.0 * (fx - fy), 200.0 * (fy - fz)]
        })
        .collect()
}

fn from_lab(lab: &[[f32; 3]]) -> Vec<[u8; 3]> {
    let (xn, yn, zn) = (0.95047f32, 1.0f32, 1.08883f32);
    lab.iter()
        .map(|c| {
            let fy = (c[0] + 16.0) / 116.0;
            let fx = fy + c[1] / 500.0;
            let fz = fy - c[2] / 200.0;
            let inv = |t: f32| if t.powi(3) > 0.008856 { t.powi(3) } else { (t - 16.0 / 116.0) / 7.787 };
            let x = xn * inv(fx);
            let y = yn * inv(fy);
            let z = zn * inv(fz);
            let r = 3.2406 * x - 1.5372 * y - 0.4986 * z;
            let g = -0.9689 * x + 1.8758 * y + 0.0415 * z;
            let b = 0.0557 * x - 0.2040 * y + 1.0570 * z;
            [
                (linear_to_srgb(r).clamp(0.0, 1.0) * 255.0) as u8,
                (linear_to_srgb(g).clamp(0.0, 1.0) * 255.0) as u8,
                (linear_to_srgb(b).clamp(0.0, 1.0) * 255.0) as u8,
            ]
        })
        .collect()
}

fn stats(v: &[[f32; 3]], c: usize) -> (f32, f32) {
    let n = v.len().max(1) as f32;
    let mean = v.iter().map(|p| p[c]).sum::<f32>() / n;
    let var = v.iter().map(|p| (p[c] - mean).powi(2)).sum::<f32>() / n;
    (mean, var.sqrt())
}

/// Give `face` the LAB mean and standard deviation of `target`.
pub fn colour_match(face: &mut image::RgbImage, target: &image::RgbImage) {
    let mut src = to_lab(face);
    let tgt = to_lab(target);
    for c in 0..3 {
        let (sm, ss) = stats(&src, c);
        let (tm, ts) = stats(&tgt, c);
        let scale = if ss < 1e-6 { 1.0 } else { ts / ss };
        for p in src.iter_mut() {
            p[c] = (p[c] - sm) * scale + tm;
        }
    }
    let rgb = from_lab(&src);
    for (px, v) in face.pixels_mut().zip(rgb.iter()) {
        *px = image::Rgb(*v);
    }
}

/// Detect every face in `img`, repair each with `model`, paste them back.
/// Returns how many faces were repaired.
pub fn restore_faces(
    detector: &mut Session,
    model: &mut Session,
    img: &mut image::RgbImage,
    fidelity: f32,
) -> Result<usize> {
    let faces = detect(detector, img)?;
    let mut done = 0;
    for f in faces.iter().take(16) {
        let m = similarity(&f.landmarks);
        let crop = warp_to_512(img, &m);
        let mut fixed = run_model(model, &crop, fidelity)?;
        colour_match(&mut fixed, &crop);
        paste(img, &fixed, &m);
        done += 1;
    }
    Ok(done)
}

fn warp_to_512(img: &image::RgbImage, m: &[f32; 6]) -> image::RgbImage {
    let mut out = image::RgbImage::new(512, 512);
    for y in 0..512 {
        for x in 0..512 {
            let (u, v) = apply(m, x as f32, y as f32);
            let px = sample(img, u, v);
            out.put_pixel(x, y, px);
        }
    }
    out
}

fn run_model(session: &mut Session, face: &image::RgbImage, fidelity: f32) -> Result<image::RgbImage> {
    let mut input = Array4::<f32>::zeros((1, 3, 512, 512));
    for (x, y, p) in face.enumerate_pixels() {
        for c in 0..3 {
            input[[0, c as usize, y as usize, x as usize]] = (p.0[c] as f32 / 255.0 - 0.5) / 0.5;
        }
    }
    let tensor = Tensor::from_array(input).map_err(|e| anyhow!("{e}"))?;
    // CodeFormer takes a fidelity weight; the others take the image alone.
    let mut feeds: Vec<(String, ort::session::SessionInputValue)> = Vec::new();
    for i in session.inputs().iter() {
        let iname = i.name().to_string();
        if iname == "input" || iname == "image" || iname == "x" {
            feeds.push((iname, tensor.clone().into()));
        } else {
            let w = Tensor::from_array((vec![1i64], vec![fidelity])).map_err(|e| anyhow!("{e}"))?;
            feeds.push((iname, w.into()));
        }
    }
    let outputs = session.run(feeds).map_err(|e| anyhow!("{e}"))?;
    let arr = outputs[0].try_extract_array::<f32>().map_err(|e| anyhow!("{e}"))?;
    let mut out = image::RgbImage::new(512, 512);
    for y in 0..512usize {
        for x in 0..512usize {
            let mut px = [0u8; 3];
            for c in 0..3 {
                let v = (arr[[0, c, y, x]] * 0.5 + 0.5) * 255.0;
                px[c] = v.clamp(0.0, 255.0) as u8;
            }
            out.put_pixel(x as u32, y as u32, image::Rgb(px));
        }
    }
    Ok(out)
}

pub fn require_face_model(has: bool) -> Result<()> {
    if has {
        Ok(())
    } else {
        Err(anyhow!("face model missing"))
    }
}
