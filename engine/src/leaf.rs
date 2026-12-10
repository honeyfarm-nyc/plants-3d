//! Leaf outlines and attachment: named and custom blade profiles, petioles, droop, midrib fold, toothed margins,
//! and leaf arrangement (phyllotaxis) along shoots.
use crate::grow::{add, cross, hypot, scale, subtract, unit, GOLDEN_ANGLE};
use crate::project::{Project, Vec3};
use std::f64::consts::PI;

pub const SHAPES: [&str; 10] =
    ["card", "elliptic", "ovate", "obovate", "lanceolate", "linear", "needle", "round", "cordate", "lobed"];

/// Blade half-width (0-1) at `s` from base (0) to tip (1) for a named outline.
pub fn named_profile(shape: &str, s: f64) -> f64 {
    let s = s.clamp(0.0, 1.0);
    let arch = |x: f64| (PI * x.clamp(0.0, 1.0)).sin().max(0.0);
    match shape {
        "ovate" => arch(s.powf(0.72)).powf(0.8),
        "obovate" => arch(s.powf(1.6)).powf(0.8),
        "lanceolate" => arch(s.powf(0.55)).powf(0.9),
        "linear" => (s * 12.0).min((1.0 - s) * 4.0).min(1.0).powf(0.7),
        "needle" => (s * 20.0).min((1.0 - s) * 6.0).min(1.0) * 0.35,
        "round" => (1.0 - (2.0 * s - 1.0).powi(2)).max(0.0).sqrt(),
        "cordate" => if s >= 1.0 { 0.0 } else { arch(0.15 + 0.85 * s.powf(1.15)).powf(0.7) },
        "lobed" => arch(s.powf(0.72)).powf(0.8) * (0.55 + 0.45 * (3.0 * PI * s).cos().abs().powf(0.6)),
        _ => arch(s).powf(0.75), // elliptic
    }
}

/// Custom profile: linear interpolation through `values`, evenly spaced from base to tip.
pub fn custom_profile(values: &[f64], s: f64) -> f64 {
    match values.len() {
        0 => 0.0,
        1 => values[0],
        n => {
            let x = s.clamp(0.0, 1.0) * (n - 1) as f64;
            let i = (x.floor() as usize).min(n - 2);
            values[i] + (values[i + 1] - values[i]) * (x - i as f64)
        }
    }
}

/// The outline in use: "custom" for a leaf profile, a named shape, or None for the classic card. Grasses and
/// bulbs default to strap leaves, ferns to lanceolate leaflets, and succulents to obovate leaves.
pub fn effective_shape(p: &Project) -> Option<&str> {
    if !p.leaf_profile.is_empty() {
        return Some("custom");
    }
    if p.leaf_shape != "card" {
        return Some(&p.leaf_shape);
    }
    match p.form.as_str() {
        "grass" | "bulb" => Some("linear"),
        "fern" => Some("lanceolate"),
        "bamboo" => Some("lanceolate"),
        "palm" => Some(if p.frond_type == "fan" { "linear" } else { "lanceolate" }),
        "succulent" => Some("obovate"),
        _ => None,
    }
}

/// Whether leaves use a shaped blade mesh instead of the classic four-point card.
pub fn shaped(p: &Project) -> bool {
    effective_shape(p).is_some()
}

/// A shaped blade: rows of [left, midrib, right] from petiole to tip, texture v per row, texture u at each row's
/// edges, and, for thick (succulent) leaves, the underside midrib point per row.
pub struct Blade {
    pub rows: Vec<[Vec3; 3]>,
    pub along: Vec<f64>,
    pub edges: Vec<[f64; 2]>,
    pub under: Option<Vec<Vec3>>,
}

/// Node position along a shoot and turn around it for leaf `i` of `count`, without the per-shoot random turn.
/// "spiral" keeps the original golden-angle placement exactly.
pub fn arrangement(phyllotaxis: &str, i: u32, count: u32) -> (f64, f64) {
    let per_node = match phyllotaxis { "opposite" => 2, "whorled" => 3, _ => 1 };
    let node = i / per_node;
    let nodes = count.div_ceil(per_node);
    let position = (node + 1) as f64 / (nodes + 1) as f64;
    let turn = match phyllotaxis {
        "alternate" => i as f64 * PI,
        // Decussate pairs: each pair turns 90 degrees from the last.
        "opposite" => node as f64 * PI / 2.0 + (i % 2) as f64 * PI,
        "whorled" => node as f64 * PI / 3.0 + (i % 3) as f64 * 2.0 * PI / 3.0,
        _ => i as f64 * GOLDEN_ANGLE,
    };
    (position, turn)
}

/// Texture-space half-width of the procedural leaf at `v` (mirrors leafTexture in src/textures.js), so shaped
/// blades map inside the opaque part of the texture and keep their geometric outline.
fn texture_half(v: f64) -> f64 {
    (0.46 * (PI * v).sin().powf(0.85)).min(0.96 * v.min(1.0 - v) + 0.02)
}

/// A shaped blade: rows of [left, midrib, right] points from the petiole base to the tip, with texture v per row.
/// The blade follows the card's frame: base `points[0]`, tip `points[2]`, width across `points[1]`-`points[3]`.
pub fn blade(p: &Project, points: &[Vec3; 4]) -> Blade {
    let shape = effective_shape(p).unwrap_or("elliptic");
    let base = points[0];
    let span = subtract(points[2], base);
    let length = hypot(span);
    let direction = unit(span);
    let across = subtract(points[1], points[3]);
    let half_width = hypot(across) * 0.5;
    let side = unit(subtract(across, scale(direction, dot(across, direction))));
    let normal = unit(cross(side, direction));
    let lift = if normal[1] < 0.0 { scale(normal, -1.0) } else { normal };
    let detailed = p.serration > 0.0 || shape == "lobed";
    let rows = if detailed { [25, 13, 7] } else { [11, 6, 3] }[p.lod.min(2) as usize];
    // Heart-shaped leaves sweep their basal lobes back past the petiole junction.
    let notch = if shape == "cordate" { 0.22 } else { 0.0 };
    let profile = |s: f64| if shape == "custom" { custom_profile(&p.leaf_profile, s) } else { named_profile(shape, s) };
    let teeth = 12.0;

    let mut result = Vec::new();
    let mut along = Vec::new();
    let mut uv = Vec::new();
    let mut under = Vec::new();
    let stalk = p.petiole * length;
    let mut push = |center: Vec3, half: f64, v: f64, fold: f64, back: f64| {
        let edge = add(scale(lift, fold * half * 0.5), scale(direction, -back));
        result.push([add(subtract(center, scale(side, half)), edge), center, add(add(center, scale(side, half)), edge)]);
        // Thick leaves bulge below the midrib by a fraction of their width.
        under.push(subtract(center, scale(lift, p.leaf_thickness * half)));
        along.push(v);
        let u = texture_half(v) * 0.9;
        uv.push([0.5 - u, 0.5 + u]);
    };
    if stalk > 0.0 {
        let thin = (length * 0.015).min(half_width * 0.2);
        push(base, thin, 0.05, 0.0, 0.0);
        push(add(base, scale(direction, stalk)), thin, 0.05, 0.0, 0.0);
    }
    for row in 0..rows {
        let s = row as f64 / (rows - 1) as f64;
        let mut width = profile(s).clamp(0.0, 1.0);
        if p.serration > 0.0 && s > 0.05 && s < 0.97 {
            width *= 1.0 - p.serration * 0.3 * (s * teeth).fract();
        }
        // Droop bends the blade toward the ground (or up, when negative) more strongly toward the tip.
        let droop = [0.0, -p.leaf_droop * length * 0.35 * s * s, 0.0];
        let center = add(add(base, scale(direction, stalk + s * length)), droop);
        push(center, width * half_width, 0.05 + 0.92 * s, p.leaf_fold, notch * length * (1.0 - s).powi(3) * width);
    }
    Blade { rows: result, along, edges: uv, under: if p.leaf_thickness > 0.0 { Some(under) } else { None } }
}

fn dot(a: Vec3, b: Vec3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
