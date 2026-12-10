//! Flower geometry: petals around a centre, and composite heads with a spiral disc of florets.
//! Placement on the plant (spikes, racemes, umbels, rosette stalks) lives in `grow`.
use crate::grow::{add, cross, hypot, scale, subtract, unit, GOLDEN_ANGLE};
use crate::project::Vec3;
use serde::Serialize;
use std::f64::consts::PI;

/// One flower or composite head. `petals` are quads; `disc` holds the centre polygon and, on heads, floret quads,
/// plus stamens and the pistil of shaped flowers. `corolla` is the lofted surface of a cup, bell, trumpet or tube.
#[derive(Debug, Clone, Serialize)]
pub struct Bloom {
    pub id: String,
    pub parent: String,
    pub center: Vec3,
    pub normal: Vec3,
    pub petals: Vec<[Vec3; 4]>,
    pub disc: Vec<Vec<Vec3>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub corolla: Option<Corolla>,
}

/// A lofted corolla: rings from the base (ring 0) to the mouth, each with the same number of (point, normal) pairs
/// around the flower axis. The last point of each ring repeats the first, so UVs wrap without a seam.
#[derive(Debug, Clone, Serialize)]
pub struct Corolla {
    pub rings: Vec<Vec<(Vec3, Vec3)>>,
}

pub const FLOWER_SHAPES: [&str; 6] = ["flat", "cup", "bell", "trumpet", "tube", "corona"];

/// How shaped flowers are built: `shape` (one of FLOWER_SHAPES), `depth` (corolla length as a multiple of the
/// shape's own proportion), `flare` (0-1, how far the mouth and lobes turn outward), `opening` (0-1, bud to open),
/// and the detail level.
#[derive(Debug, Clone)]
pub struct Style {
    pub shape: String,
    pub depth: f64,
    pub flare: f64,
    pub opening: f64,
    pub lod: u32,
}

/// Corolla radius as a fraction of the mouth radius at fraction `t` from base (0) to mouth (1).
fn profile(shape: &str, t: f64, flare: f64) -> f64 {
    match shape {
        // Tulip: swells quickly from a narrow base, rises almost straight and turns in slightly at the rim.
        "cup" => (0.3 + 0.7 * (PI * 0.5 * (t / 0.55).min(1.0)).sin()) * (1.0 - 0.08 * ((t - 0.75).max(0.0) / 0.25).powi(2))
            * (1.0 + 0.25 * flare * t.powi(6)),
        // Bell: widens steadily, then the rim flares out.
        "bell" => 0.35 + 0.45 * t + 0.2 * (1.0 + 2.0 * flare) * t.powi(4),
        // Trumpet (and the daffodil's corona): a slender tube, then opens wide.
        "trumpet" | "corona" => 0.2 + 0.8 * t.powf(2.0 + 2.0 * (1.0 - flare)),
        // Tube: nearly straight, flaring only at the very end.
        _ => 0.45 + 0.1 * t + 0.45 * flare * t.powi(12),
    }
}

/// Corolla length as a multiple of the mouth diameter, for each shape at depth 1.
fn proportion(shape: &str) -> f64 {
    match shape {
        "cup" => 0.95,
        "bell" => 1.4,
        "trumpet" => 1.2,
        "corona" => 0.45,
        _ => 2.6,
    }
}

fn dot(a: Vec3, b: Vec3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

/// Lofts a corolla of mouth diameter `size` along `normal` from `center`, with `lobes` scalloped lobes at the mouth:
/// notches cut down between lobes, and lobe tips curl outward and back with `flare`.
#[allow(clippy::too_many_arguments)]
fn corolla(center: Vec3, normal: Vec3, u: Vec3, v: Vec3, size: f64, lobes: u32, turn: f64, style: &Style) -> Corolla {
    let lod = style.lod.min(2) as usize;
    let per_lobe = [6usize, 4, 2][lod];
    let lobes = lobes.max(3) as usize;
    let sides = lobes * per_lobe;
    let rings = [10usize, 6, 4][lod];
    let open = 0.25 + 0.75 * style.opening.clamp(0.0, 1.0);
    let mouth = size * 0.5 * open;
    let length = size * proportion(&style.shape) * style.depth.max(0.05);
    let notch = if style.shape == "tube" { 0.12 } else { 0.28 };
    let point = |ring: usize, side: usize| -> Vec3 {
        let t = ring as f64 / rings as f64;
        let angle = 2.0 * PI * side as f64 / sides as f64;
        // 1 in a lobe's middle, 0 in the notch between two lobes.
        let lobe = (0.5 + 0.5 * (lobes as f64 * angle).cos()).powf(0.6);
        let zone = ((t - 0.6) / 0.4).max(0.0);
        let radius = mouth * profile(&style.shape, t, style.flare * open) * (1.0 + 0.12 * style.flare * lobe * zone * zone);
        let along = length * t * (1.0 - notch * (1.0 - lobe) * zone.powf(1.5))
            - length * 0.18 * style.flare * open * lobe * zone.powi(3);
        let a = turn + angle;
        let radial = add(scale(u, a.cos()), scale(v, a.sin()));
        add(add(center, scale(normal, along)), scale(radial, radius))
    };
    let grid: Vec<Vec<Vec3>> = (0..=rings).map(|r| (0..=sides).map(|s| point(r, s % sides)).collect()).collect();
    // Normals from central differences on the grid, oriented away from the flower axis.
    let rings = (0..=rings).map(|r| (0..=sides).map(|s| {
        let along = subtract(grid[(r + 1).min(rings)][s], grid[r.saturating_sub(1)][s]);
        let around = subtract(grid[r][(s + 1) % sides], grid[r][(s + sides - 1) % sides]);
        let offset = subtract(grid[r][s], center);
        let outward = subtract(offset, scale(normal, dot(offset, normal)));
        let mut n = cross(around, along);
        if dot(n, outward) < 0.0 {
            n = scale(n, -1.0);
        }
        (grid[r][s], if hypot(n) > 1e-12 { unit(n) } else { normal })
    }).collect()).collect();
    Corolla { rings }
}

/// Stamens (filament and anther as thin quads) around the centre of a shaped flower, and a pistil on its axis, all
/// in the centre colour. `reach` is how far along the axis they extend.
#[allow(clippy::too_many_arguments)]
fn stamens(center: Vec3, normal: Vec3, u: Vec3, v: Vec3, size: f64, count: u32, turn: f64, reach: f64) -> Vec<Vec<Vec3>> {
    let width = size * 0.006;
    let stick = |base: Vec3, tip: Vec3, side: Vec3, w: f64| vec![
        add(base, scale(side, w)), add(tip, scale(side, w)), subtract(tip, scale(side, w)), subtract(base, scale(side, w))];
    let mut parts = Vec::new();
    for k in 0..count {
        let a = turn + 2.0 * PI * (k as f64 + 0.5) / count as f64;
        let radial = add(scale(u, a.cos()), scale(v, a.sin()));
        let base = add(center, scale(radial, size * 0.03));
        let tip = add(add(center, scale(normal, reach)), scale(radial, size * 0.09));
        let side = unit(cross(normal, radial));
        parts.push(stick(base, tip, side, width));
        parts.push(stick(tip, add(tip, scale(subtract(tip, base), 0.1)), side, width * 2.0));
    }
    parts.push(stick(center, add(center, scale(normal, reach * 1.08)), u, width * 1.3));
    parts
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
/// in a sunflower spiral and narrow ray petals. Otherwise `style.shape` decides: "flat" gives broad, slightly
/// cupped petals; cup, bell, trumpet and tube give a lofted corolla with `petals` lobes, stamens and a pistil;
/// "corona" gives the flat petals around a short trumpet (daffodil).
#[allow(clippy::too_many_arguments)]
pub fn bloom(id: String, parent: String, center: Vec3, normal: Vec3, size: f64, petals: u32, florets: u32, head: bool,
    turn: f64, style: &Style) -> Bloom {
    let normal = unit(normal);
    let (u, v) = frame(normal);
    let shaped = !head && FLOWER_SHAPES.contains(&style.shape.as_str()) && style.shape != "flat";
    if shaped && style.shape != "corona" {
        let corolla = corolla(center, normal, u, v, size, petals, turn, style);
        let depth = size * proportion(&style.shape) * style.depth.max(0.05);
        let disc = stamens(center, normal, u, v, size, petals.clamp(3, 8), turn, depth * 0.6);
        return Bloom { id, parent, center, normal, petals: Vec::new(), disc, corolla: Some(corolla) };
    }
    let radius = size * 0.5;
    let dot = size * 0.045;
    let disc_radius = if head { (0.5 * dot * (florets.max(1) as f64).sqrt() * 1.15).min(size * 0.3) } else { size * 0.12 };
    let lift = |amount: f64| scale(normal, amount);
    let around = |angle: f64, distance: f64| add(scale(u, angle.cos() * distance), scale(v, angle.sin() * distance));

    let mut result = Bloom { id, parent, center, normal, petals: Vec::new(), disc: Vec::new(), corolla: None };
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
    if !shaped {
        result.disc.push((0..sides).map(|k| add(base, around(2.0 * PI * k as f64 / sides as f64, disc_radius))).collect());
    } else {
        // Daffodil: a short trumpet (the corona) rises from the middle of the flat petals.
        let trumpet = Style { shape: "corona".into(), ..style.clone() };
        let cup = size * 0.42;
        result.corolla = Some(corolla(add(center, lift(size * 0.01)), normal, u, v, cup, petals.max(6), turn, &trumpet));
        result.disc.extend(stamens(center, normal, u, v, cup, petals.clamp(3, 6), turn,
            cup * proportion("corona") * style.depth.max(0.05) * 0.8));
    }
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
