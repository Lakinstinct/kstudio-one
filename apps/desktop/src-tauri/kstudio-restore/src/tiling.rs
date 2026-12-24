//! Tile planning and stitching.
//!
//! The peak is one tile, so this is where a 4 GB card is respected or not.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Tile {
    pub x: u32,
    pub y: u32,
    pub w: u32,
    pub h: u32,
}

/// Cover `width x height` with tiles of at most `tile` pixels, overlapping by
/// `overlap`. Edge tiles are clipped, never padded up, so no tile is larger
/// than the budget the caller asked for.
pub fn plan(width: u32, height: u32, tile: u32, overlap: u32) -> Vec<Tile> {
    assert!(tile > 0, "tile must be positive");
    assert!(overlap * 2 < tile, "overlap must be less than half the tile");
    let stride = tile - overlap;
    let mut xs = vec![0u32];
    let mut x = 0u32;
    while x + tile < width {
        x += stride;
        xs.push(x);
    }
    let mut ys = vec![0u32];
    let mut y = 0u32;
    while y + tile < height {
        y += stride;
        ys.push(y);
    }
    let mut out = Vec::with_capacity(xs.len() * ys.len());
    for &yy in &ys {
        for &xx in &xs {
            out.push(Tile {
                x: xx,
                y: yy,
                w: tile.min(width - xx),
                h: tile.min(height - yy),
            });
        }
    }
    out
}

/// Linear ramp across the overlap band, so a stitched picture has no seam.
/// Returns a `w*h` mask in row-major order.
pub fn feather(w: u32, h: u32, overlap: u32, scale: u32) -> Vec<f32> {
    let band = (overlap * scale).max(1) as usize;
    let (w, h) = (w as usize, h as usize);
    let mut m = vec![1.0f32; w * h];
    let ramp: Vec<f32> = (0..band).map(|i| i as f32 / (band as f32 - 1.0).max(1.0)).collect();
    for row in 0..h {
        for col in 0..w {
            let mut f = 1.0f32;
            if w > 2 * band {
                if col < band {
                    f *= ramp[col];
                } else if col >= w - band {
                    f *= ramp[w - 1 - col];
                }
            }
            if h > 2 * band {
                if row < band {
                    f *= ramp[row];
                } else if row >= h - band {
                    f *= ramp[h - 1 - row];
                }
            }
            m[row * w + col] = f;
        }
    }
    m
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tiles_cover_every_pixel_once_per_axis() {
        let tiles = plan(225, 300, 112, 16);
        assert_eq!(tiles.len(), 9);
        // no tile exceeds the budget
        for t in &tiles {
            assert!(t.w <= 112 && t.h <= 112);
            assert!(t.x + t.w <= 225 && t.y + t.h <= 300);
        }
        // the last row and column are reached
        assert!(tiles.iter().any(|t| t.x + t.w == 225));
        assert!(tiles.iter().any(|t| t.y + t.h == 300));
    }

    #[test]
    fn exact_fit_is_one_tile() {
        assert_eq!(plan(512, 512, 512, 32).len(), 1);
    }

    #[test]
    fn feather_ramps_at_the_edge_and_is_one_in_the_middle() {
        // band = overlap * scale = 32 px, and 256 leaves room for a ramp
        let f = feather(256, 256, 8, 4);
        assert!((f[128 * 256 + 128] - 1.0).abs() < 1e-6);
        assert!(f[0] < 0.05, "corner must be almost fully weighted to the neighbour");
        assert!(f[8 * 256 + 128] > 0.2 && f[8 * 256 + 128] < 0.4);
    }

    #[test]
    fn feather_is_flat_when_the_band_covers_the_tile() {
        // no room to ramp: every pixel keeps full weight
        let f = feather(64, 64, 8, 4);
        assert!(f.iter().all(|v| (*v - 1.0).abs() < 1e-6));
    }
}
