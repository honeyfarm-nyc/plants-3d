//! Bark height fields shared with the procedural bark texture (barkHeight in src/textures.js; keep the two in step),
//! so geometric bark relief lines up with the texture's ridges and furrows.
use std::f64::consts::PI;

fn hash(x: i64, y: i64, channel: u32) -> f64 {
    let mut h = (x as u32).wrapping_mul(0x27d4eb2d) ^ (y as u32).wrapping_mul(0x165667b1) ^ channel.wrapping_mul(0x9e3779b1);
    h = (h ^ (h >> 15)).wrapping_mul(0x85ebca6b);
    h = (h ^ (h >> 13)).wrapping_mul(0xc2b2ae35);
    (h ^ (h >> 16)) as f64 / 4294967296.0
}

/// Value noise on a lattice that wraps every `period` cells.
fn noise(u: f64, v: f64, period: i64, channel: u32) -> f64 {
    let (x, y) = (u * period as f64, v * period as f64);
    let (x0, y0) = (x.floor(), y.floor());
    let (fx, fy) = (x - x0, y - y0);
    let (sx, sy) = (fx * fx * (3.0 - 2.0 * fx), fy * fy * (3.0 - 2.0 * fy));
    let (x0, y0) = (x0 as i64, y0 as i64);
    let at = |i: i64, j: i64| hash((x0 + i).rem_euclid(period), (y0 + j).rem_euclid(period), channel);
    let top = at(0, 0) + (at(1, 0) - at(0, 0)) * sx;
    let bottom = at(0, 1) + (at(1, 1) - at(0, 1)) * sx;
    top + (bottom - top) * sy
}

/// Bark height at texture coordinates (u around, v along; the texture tiles every 1): 0 in the furrows, 1 on the ridges.
pub fn bark_height(u: f64, v: f64, style: &str) -> f64 {
    let (u, v) = (u.rem_euclid(1.0), v.rem_euclid(1.0));
    match style {
        "plated" => {
            let column = u * 5.0 + noise(u, v, 4, 1) * 0.5;
            let plate = (PI * column).sin().abs().powf(0.3);
            let shift = hash((column.floor() as i64).rem_euclid(5), 0, 5);
            let crack = (PI * (v * 3.0 + shift + noise(u, v, 8, 4) * 0.3)).sin().abs().powf(0.25);
            plate * crack
        }
        "smooth" => {
            let band = (PI * (v * 10.0 + noise(u, v, 4, 6) * 0.8)).sin().abs();
            let dash = ((noise(u, v, 16, 7) - 0.5) * 5.0).clamp(0.0, 1.0);
            1.0 - 0.6 * dash * ((band - 0.85) / 0.15).max(0.0)
        }
        _ => {
            let wobble = noise(u, v, 4, 1) * 0.6 + noise(u, v, 16, 2) * 0.15;
            (PI * (u * 9.0 + wobble)).sin().abs().powf(0.6)
        }
    }
}

/// Deterministic value in [0, 1) for a point, for patchy moss.
pub fn patch(point: [f64; 3]) -> f64 {
    noise(point[0] * 0.9 + 0.37, point[1] * 0.9 + point[2] * 0.53, 64, 9)
}
