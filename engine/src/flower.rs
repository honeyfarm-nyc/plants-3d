//! Flower geometry: petals around a centre, and composite heads with a spiral disc of florets.
//! Placement on the plant (spikes, racemes, umbels, rosette stalks) lives in `grow`.
use crate::grow::{add, cross, hypot, scale, subtract, unit, GOLDEN_ANGLE};
use crate::project::Vec3;
use serde::Serialize;
use std::f64::consts::PI;

/// One flower or composite head. `petals` are quads; `disc` holds the centre polygon and, on heads, floret quads.
#[derive(Debug, Clone, Serialize)]
pub struct Bloom {
    pub id: String,
    pub parent: String,
    pub center: Vec3,
    pub normal: Vec3,
    pub petals: Vec<[Vec3; 4]>,
    pub disc: Vec<Vec<Vec3>>,
}

/// Two unit vectors spanning the plane perpendicular to `normal`.
pub fn frame(normal: Vec3) -> (Vec3, Vec3) {
    let reference = if normal[1].abs() > 0.95 { [1.0, 0.0, 0.0] } else { [0.0, 1.0, 0.0] };
    let u = unit(cross(reference, normal));
    (u, cross(normal, u))
}

/// Face direction tilted `angle` radians from horizontal toward +Y, turned to the compass direction of `outward`.
/// A vertical `outward` uses `fallback` (radians) for the compass direction.
pub fn facing(outward: Vec3, angle: f64, fallback: f64) -> Vec3 {
    let azimuth = if outward[0].hypot(outward[2]) > 0.05 { outward[2].atan2(outward[0]) } else { fallback };
    [angle.cos() * azimuth.cos(), angle.sin(), angle.cos() * azimuth.sin()]
}

/// Tilts between `outward` (angle 0) and `axis` (angle 90°); both must be unit and roughly perpendicular.
pub fn tilt(outward: Vec3, axis: Vec3, angle: f64) -> Vec3 {
    let mixed = add(scale(outward, angle.cos()), scale(axis, angle.sin()));
    if hypot(mixed) > 1e-9 { unit(mixed) } else { axis }
}

/// Builds a flower of diameter `size` facing `normal`. `head` makes a composite head with `florets` disc florets
/// in a sunflower spiral and narrow ray petals; otherwise a simple flower with broad, slightly cupped petals.
#[allow(clippy::too_many_arguments)]
pub fn bloom(id: String, parent: String, center: Vec3, normal: Vec3, size: f64, petals: u32, florets: u32, head: bool,
    turn: f64) -> Bloom {
    let normal = unit(normal);
    let (u, v) = frame(normal);
    let radius = size * 0.5;
    let dot = size * 0.045;
    let disc_radius = if head { (0.5 * dot * (florets.max(1) as f64).sqrt() * 1.15).min(size * 0.3) } else { size * 0.12 };
    let lift = |amount: f64| scale(normal, amount);
    let around = |angle: f64, distance: f64| add(scale(u, angle.cos() * distance), scale(v, angle.sin() * distance));

    let mut result = Bloom { id, parent, center, normal, petals: Vec::new(), disc: Vec::new() };
    let count = petals as f64;
    for k in 0..petals {
        let angle = turn + 2.0 * PI * k as f64 / count;
        let direction = around(angle, 1.0);
        let side = unit(cross(normal, direction));
        let inner = add(center, scale(direction, disc_radius * 0.8));
        let length = radius - disc_radius * 0.8;
        if length <= 0.0 {
            continue;
        }
        let tip = add(add(center, scale(direction, radius)), lift(radius * if head { 0.05 } else { 0.14 }));
        let half_width = (length * if head { 0.2 } else { 0.38 }).min(PI * radius / count * 0.6);
        let middle = add(add(inner, scale(subtract(tip, inner), 0.55)), lift(length * 0.06));
        result.petals.push([inner, add(middle, scale(side, half_width)), tip, subtract(middle, scale(side, half_width))]);
    }
    // Centre disc, counter-clockwise around the normal so it faces outward.
    let sides = if head { 12 } else { 6 };
    let base = add(center, lift(size * 0.01));
    result.disc.push((0..sides).map(|k| add(base, around(2.0 * PI * k as f64 / sides as f64, disc_radius))).collect());
    if head {
        let dome = size * 0.04;
        let half = dot * 0.55;
        for k in 0..florets {
            let r = disc_radius * ((k as f64 + 0.5) / florets as f64).sqrt();
            let spot = add(add(center, around(k as f64 * GOLDEN_ANGLE, r)), lift(size * 0.02 + dome * (1.0 - (r / disc_radius).powi(2))));
            result.disc.push(vec![add(spot, scale(u, half)), add(spot, scale(v, half)), subtract(spot, scale(u, half)),
                subtract(spot, scale(v, half))]);
        }
    }
    result
}

/// One fruit: an ellipsoid (round, pod) or a scaled cone, hanging along `axis` from its attachment.
#[derive(Debug, Clone, Serialize)]
pub struct Fruit {
    pub id: String,
    pub parent: String,
    pub kind: String,
    pub center: Vec3,
    pub axis: Vec3,
    pub radius: f64,
    /// Half-length along the axis.
    pub length: f64,
    pub turn: f64,
}

pub const FRUITS: [&str; 4] = ["none", "round", "pod", "cone"];

pub fn fruit(id: String, parent: String, kind: &str, center: Vec3, axis: Vec3, radius: f64, turn: f64) -> Fruit {
    let (width, length) = match kind {
        "pod" => (radius * 0.45, radius * 2.6),
        "cone" => (radius * 0.75, radius * 1.4),
        _ => (radius, radius * 0.95),
    };
    Fruit { id, parent, kind: kind.to_string(), center, axis: unit(axis), radius: width, length, turn }
}

/// Surface rings of a fruit: `rings + 1` rings of `sides` points (with normals) from the stalk end to the far end.
/// Cones get scale ridges; pods taper at both ends and curve slightly.
pub fn fruit_surface(f: &Fruit, rings: usize, sides: usize) -> Vec<Vec<(Vec3, Vec3)>> {
    let (u, v) = frame(f.axis);
    (0..=rings).map(|ring| {
        let t = ring as f64 / rings as f64; // 0 at the stalk, 1 at the far end
        let polar = PI * t;
        let mut width = polar.sin();
        if f.kind == "bulb" {
            // Onion shape: a narrow neck at the top (the stalk end) swelling to a round base.
            width *= 0.22 + 0.78 * (t * 1.8).min(1.0);
        }
        if f.kind == "cone" {
            width *= (1.0 - 0.35 * t) * if ring % 2 == 1 { 0.82 } else { 1.0 };
        }
        let along = -polar.cos() * f.length;
        let bend = if f.kind == "pod" { scale(u, f.length * 0.25 * width) } else { [0.0; 3] };
        (0..sides).map(|k| {
            let a = f.turn + 2.0 * PI * k as f64 / sides as f64;
            let radial = add(scale(u, a.cos()), scale(v, a.sin()));
            let point = add(add(add(f.center, scale(f.axis, along)), scale(radial, width * f.radius)), bend);
            let normal = unit(add(scale(radial, polar.sin() / f.radius.max(1e-9)), scale(f.axis, -polar.cos() / f.length.max(1e-9))));
            (point, normal)
        }).collect()
    }).collect()
}
