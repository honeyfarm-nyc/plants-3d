//! Seeded plant growth for woody plants (trunk, branches, twigs) and herbaceous forms (soft stems, basal rosettes).
use crate::flower::{bloom, facing, fruit, tilt, Bloom, Fruit, Style};
use crate::leaf::{arrangement, blade, shaped};
use crate::project::{Project, Vec3, Volume};
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::f64::consts::PI;

pub const GOLDEN_ANGLE: f64 = 2.399_963_229_728_653_3; // PI * (3 - sqrt(5))
pub(crate) const MAX_SURFACE_ROOTS: u32 = 16;

#[derive(Debug, Clone, Serialize)]
pub struct Segment {
    pub id: String,
    pub parent: Option<String>,
    pub start: Vec3,
    pub end: Vec3,
    pub bend: Vec3,
    pub radius: f64,
    pub tip: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub nodes: Option<Vec<Vec3>>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Leaf {
    pub id: String,
    pub parent: String,
    /// The classic leaf card: base, one side, tip, other side. Shaped leaves keep it as their frame and bounds.
    pub points: [Vec3; 4],
    /// Shaped blade rows of [left, midrib, right] from petiole to tip (absent for card leaves).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub blade: Option<Vec<[Vec3; 3]>>,
    /// Texture v per blade row, and texture u at the row's left and right edges.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub blade_uv: Option<(Vec<f64>, Vec<[f64; 2]>)>,
    /// Underside midrib per blade row for thick (succulent) leaves.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub blade_under: Option<Vec<Vec3>>,
}

impl Leaf {
    fn new(p: &Project, id: String, parent: String, points: [Vec3; 4]) -> Leaf {
        if !shaped(p) {
            return Leaf { id, parent, points, blade: None, blade_uv: None, blade_under: None };
        }
        let shape = blade(p, &points);
        Leaf { id, parent, points, blade: Some(shape.rows), blade_uv: Some((shape.along, shape.edges)), blade_under: shape.under }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct Tree {
    pub segments: Vec<Segment>,
    pub leaves: Vec<Leaf>,
    pub flowers: Vec<Bloom>,
    pub fruit: Vec<Fruit>,
    /// Woody or fleshy organs meshed with the bark material, such as a bulb.
    pub bodies: Vec<Fruit>,
}

pub fn add(a: Vec3, b: Vec3) -> Vec3 {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}
pub fn scale(a: Vec3, f: f64) -> Vec3 {
    [a[0] * f, a[1] * f, a[2] * f]
}
pub fn subtract(a: Vec3, b: Vec3) -> Vec3 {
    add(a, scale(b, -1.0))
}
pub fn between(a: Vec3, b: Vec3, t: f64) -> Vec3 {
    add(a, scale(subtract(b, a), t))
}
pub fn hypot(v: Vec3) -> f64 {
    (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt()
}
pub fn cross(a: Vec3, b: Vec3) -> Vec3 {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
pub fn unit(v: Vec3) -> Vec3 {
    scale(v, 1.0 / hypot(v))
}

/// Same hash as `random(seed, id, channel)` in src/tree.js.
pub fn is_root(id: &str) -> bool {
    id.starts_with("root-")
}

fn is_drawn(id: &str) -> bool {
    id.starts_with("drawn-") && !id.contains('/')
}

pub fn random(seed: i64, id: &str, channel: &str) -> f64 {
    let mut hash = (seed as i32 as u32) ^ 0x811c_9dc5;
    for byte in id.bytes().chain(":".bytes()).chain(channel.bytes()) {
        hash = (hash ^ byte as u32).wrapping_mul(0x0100_0193);
    }
    hash ^= hash >> 16;
    hash = hash.wrapping_mul(0x7feb_352d);
    hash ^= hash >> 15;
    hash = hash.wrapping_mul(0x846c_a68b);
    (hash ^ (hash >> 16)) as f64 / 4_294_967_296.0
}

/// Catmull-Rom offset and derivative through spine nodes, zero at both ends.
pub fn spine_offset(nodes: &[Vec3], fraction: f64) -> (Vec3, Vec3) {
    let count = nodes.len() as i64 + 1;
    let point = |k: i64| if k <= 0 || k >= count { [0.0; 3] } else { nodes[(k - 1) as usize] };
    let s = fraction * count as f64;
    let i = (s.floor() as i64).min(count - 1);
    let u = s - i as f64;
    let (p0, p1, p2, p3) = (point(i - 1), point(i), point(i + 1), point(i + 2));
    let mut offset = [0.0; 3];
    let mut slope = [0.0; 3];
    for c in 0..3 {
        let a = -p0[c] + p2[c];
        let b = 2.0 * p0[c] - 5.0 * p1[c] + 4.0 * p2[c] - p3[c];
        let d = -p0[c] + 3.0 * p1[c] - 3.0 * p2[c] + p3[c];
        offset[c] = 0.5 * (2.0 * p1[c] + a * u + b * u * u + d * u * u * u);
        slope[c] = 0.5 * (a + 2.0 * b * u + 3.0 * d * u * u) * count as f64;
    }
    (offset, slope)
}

pub fn centerline(item: &Segment, fraction: f64) -> Vec3 {
    let base = add(between(item.start, item.end, fraction), scale(item.bend, 4.0 * fraction * (1.0 - fraction)));
    match &item.nodes {
        Some(nodes) => add(base, spine_offset(nodes, fraction).0),
        None => base,
    }
}

pub fn direction_at(item: &Segment, fraction: f64) -> Vec3 {
    let chord = subtract(item.end, item.start);
    let base = add(chord, scale(item.bend, 4.0 * (1.0 - 2.0 * fraction)));
    let tangent = match &item.nodes {
        Some(nodes) => add(base, spine_offset(nodes, fraction).1),
        None => base,
    };
    if hypot(tangent) > 1e-12 {
        unit(tangent)
    } else if hypot(chord) > 1e-12 {
        unit(chord)
    } else {
        [0.0, 1.0, 0.0]
    }
}

/// Same as `entryFraction` in src/environment.js.
pub fn entry_fraction(start: Vec3, end: Vec3, volume: &Volume, clearance: f64) -> Option<f64> {
    let (mut enter, mut leave) = (0.0f64, 1.0f64);
    for axis in 0..3 {
        let low = volume.min[axis] - clearance;
        let high = volume.max[axis] + clearance;
        let delta = end[axis] - start[axis];
        if delta.abs() < 1e-12 {
            if start[axis] < low || start[axis] > high {
                return None;
            }
            continue;
        }
        let a = (low - start[axis]) / delta;
        let b = (high - start[axis]) / delta;
        enter = enter.max(a.min(b));
        leave = leave.min(a.max(b));
        if enter > leave {
            return None;
        }
    }
    Some(enter)
}

pub fn overlaps_card(points: &[Vec3; 4], volume: &Volume) -> bool {
    (0..3).all(|axis| {
        let high = points.iter().map(|p| p[axis]).fold(f64::NEG_INFINITY, f64::max);
        let low = points.iter().map(|p| p[axis]).fold(f64::INFINITY, f64::min);
        high >= volume.min[axis] && low <= volume.max[axis]
    })
}

/// Nearest point on any box's surface to `point`: (surface point, outward normal, distance; negative inside a box).
pub fn nearest_surface(point: Vec3, boxes: &[(Vec3, Vec3)]) -> Option<(Vec3, Vec3, f64)> {
    let mut best: Option<(Vec3, Vec3, f64)> = None;
    for (low, high) in boxes {
        let clamped = [point[0].clamp(low[0], high[0]), point[1].clamp(low[1], high[1]), point[2].clamp(low[2], high[2])];
        let offset = subtract(point, clamped);
        let distance = hypot(offset);
        let found = if distance > 1e-12 {
            (clamped, scale(offset, 1.0 / distance), distance)
        } else {
            // Inside: leave through the nearest face.
            let mut face = (f64::INFINITY, 0usize, 1.0);
            for axis in 0..3 {
                for (gap, sign) in [(point[axis] - low[axis], -1.0), (high[axis] - point[axis], 1.0)] {
                    if gap < face.0 {
                        face = (gap, axis, sign);
                    }
                }
            }
            let mut normal = [0.0; 3];
            normal[face.1] = face.2;
            let mut surface = point;
            surface[face.1] = if face.2 > 0.0 { high[face.1] } else { low[face.1] };
            (surface, normal, -face.0)
        };
        if best.map_or(true, |b| found.2 < b.2) {
            best = Some(found);
        }
    }
    best
}

/// A climber runner's walk over obstacle boxes (a wall, a building, pergola posts and beams): it crawls over the
/// ground to the nearest box, climbs its faces (drifting `sideways`), crosses the top, and hangs down the far faces or
/// trails off edges under gravity where nothing supports it. Points stay `offset` off the surfaces and above the
/// ground. Returns `length` of path as 121 points.
pub fn climb_path(start: Vec3, length: f64, boxes: &[(Vec3, Vec3)], offset: f64, sideways: f64, wander: f64, phase: f64) -> Vec<Vec3> {
    const STEPS: usize = 120;
    let step = length / STEPS as f64;
    let adhesion = offset * 2.0 + step * 1.5;
    let up = [0.0, 1.0, 0.0];
    let flat = |v: Vec3| { let h = [v[0], 0.0, v[2]]; if hypot(h) > 1e-9 { unit(h) } else { [1.0, 0.0, 0.0] } };
    let mut point = start;
    point[1] = point[1].max(offset);
    let mut heading = nearest_surface(point, boxes).map_or([phase.cos(), 0.0, phase.sin()], |(s, _, _)| flat(subtract(s, point)));
    let (mut attached, mut over) = (false, false);
    let mut topped: Option<usize> = None;
    let mut path = vec![point];
    for k in 0..STEPS {
        let wobble = (k as f64 * 0.13 + wander).sin() * 0.6;
        let near = nearest_surface(point, boxes);
        let want = match near {
            Some((_, normal, distance)) if distance <= adhesion => {
                attached = true;
                let along_face = unit(cross(up, normal));
                let want = if normal[1] > 0.5 {
                    // On top: keep heading across, wandering a little. A long, narrow top (a beam, a rail) is followed
                    // along its length, toward its farther end.
                    over = true;
                    if let Some(index) = nearest_box(point, boxes).filter(|&i| topped != Some(i)) {
                        topped = Some(index);
                        let (low, high) = boxes[index];
                        let (width, depth) = (high[0] - low[0], high[2] - low[2]);
                        if width.max(depth) > 2.0 * width.min(depth) {
                            let axis = if width > depth { 0 } else { 2 };
                            let toward = if point[axis] - low[axis] < high[axis] - point[axis] { 1.0 } else { -1.0 };
                            heading = [0.0; 3];
                            heading[axis] = toward;
                        }
                    }
                    add(heading, scale(cross(up, heading), wobble))
                } else if normal[1] < -0.5 {
                    // Under an overhang (a beam over a post): while climbing, crawl back out to its edge and around;
                    // once over the top, keep going along the underside.
                    let away = if over { heading } else { scale(heading, -1.0) };
                    add(away, scale(cross(up, away), wobble * 0.3))
                } else if over {
                    // Past the top: hang down the face.
                    add([0.0, -1.0, 0.0], scale(along_face, sideways * 0.3 + wobble * 0.3))
                } else {
                    heading = flat(scale(normal, -1.0));
                    add(up, scale(along_face, sideways + wobble * 0.4))
                };
                let projected = subtract(want, scale(normal, dot3(want, normal)));
                if hypot(projected) > 1e-9 { unit(projected) } else { up }
            }
            _ if attached => unit(add(scale(heading, 0.35), [0.0, -1.0, 0.0])),
            Some((surface, _, _)) => flat(subtract(surface, point)),
            None => unit(add(heading, [0.0, 0.2, 0.0])),
        };
        point = add(point, scale(want, step));
        // Stick to the surface (this also carries the walk around convex edges) and never sink into a box.
        if let Some((surface, normal, distance)) = nearest_surface(point, boxes) {
            if distance < adhesion {
                point = add(surface, scale(normal, offset));
            }
        }
        // Where boxes touch (a post under a beam), leaving one can land in the other: push out until clear.
        for _ in 0..4 {
            match nearest_surface(point, boxes) {
                Some((surface, normal, distance)) if distance < offset * 0.5 => point = add(surface, scale(normal, offset)),
                _ => break,
            }
        }
        point[1] = point[1].max(offset);
        path.push(point);
    }
    path
}

/// Index of the box whose surface is nearest `point` (ties go to the first).
fn nearest_box(point: Vec3, boxes: &[(Vec3, Vec3)]) -> Option<usize> {
    (0..boxes.len()).map(|i| (i, nearest_surface(point, &boxes[i..=i]).map_or(f64::INFINITY, |n| n.2)))
        .fold(None, |best: Option<(usize, f64)>, (i, d)| if best.map_or(true, |b| d < b.1) { Some((i, d)) } else { best })
        .map(|(i, _)| i)
}

fn dot3(a: Vec3, b: Vec3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

/// The point at arc-length `fraction` along a polyline.
pub fn along_path(path: &[Vec3], fraction: f64) -> Vec3 {
    let total: f64 = path.windows(2).map(|w| hypot(subtract(w[1], w[0]))).sum();
    let mut target = fraction.clamp(0.0, 1.0) * total;
    for w in path.windows(2) {
        let length = hypot(subtract(w[1], w[0]));
        if target <= length && length > 0.0 {
            return between(w[0], w[1], target / length);
        }
        target -= length;
    }
    *path.last().unwrap()
}

fn flexibility(id: &str) -> f64 {
    1.0 + 0.5 * id.matches('/').count() as f64
}

/// Light simulation state carried between growth steps: shoots shed for lack of light, and each shoot's light
/// (0-1) at the previous step, which scales how far it grows.
#[derive(Default)]
struct Light {
    shed: HashSet<String>,
    vigor: HashMap<String, f64>,
    skeleton: bool,
}

/// A pruning cut: where the removed shoot started and how it pointed, for regrowth.
#[derive(Clone)]
struct Cut {
    id: String,
    parent: String,
    start: Vec3,
    delta: Vec3,
    radius: f64,
    tip: f64,
}

struct Grower<'a> {
    p: &'a Project,
    obstacles: Vec<&'a Volume>,
    shades: Vec<&'a Volume>,
    pruned: HashSet<&'a str>,
    segments: Vec<Segment>,
    light: &'a Light,
    cuts: Vec<Cut>,
}

impl<'a> Grower<'a> {
    /// Gravity and light steer the growth direction; mirrors `tropism` in src/tree.js.
    fn tropism(&self, id: &str, parent: Option<&str>, delta: Vec3) -> Vec3 {
        let p = self.p;
        if (p.gravity == 0.0 && p.phototropism == 0.0) || is_root(id) || is_drawn(id) || p.form == "cactus" {
            return delta;
        }
        let size = hypot(delta);
        if size < 1e-12 {
            return delta;
        }
        let steer = |direction: Vec3, target: Vec3, amount: f64| {
            let mixed = add(scale(direction, 1.0 - amount), scale(target, amount));
            let length = hypot(mixed);
            if length < 1e-9 { direction } else { scale(mixed, 1.0 / length) }
        };
        let mut direction = scale(delta, 1.0 / size);
        if p.phototropism != 0.0 {
            let (azimuth, elevation) = (p.light_azimuth * PI / 180.0, p.light_elevation * PI / 180.0);
            let light = [elevation.cos() * azimuth.cos(), elevation.sin(), elevation.cos() * azimuth.sin()];
            direction = steer(direction, light, p.phototropism * if parent.is_some() { 0.5 } else { 0.2 });
        }
        if p.gravity != 0.0 && parent.is_some() {
            let target = [0.0, if p.gravity > 0.0 { -1.0 } else { 1.0 }, 0.0];
            direction = steer(direction, target, (p.gravity.abs() * 0.6 * flexibility(id)).min(0.95));
        }
        scale(direction, size)
    }

    fn segment(&mut self, id: String, parent: Option<&str>, start: Vec3, delta: Vec3, radius: f64, tip: f64) -> Option<usize> {
        self.segment_with_curve(id, parent, start, delta, radius, tip, None)
    }

    fn segment_with_curve(&mut self, id: String, parent: Option<&str>, start: Vec3, delta: Vec3, radius: f64, tip: f64, curve: Option<Vec3>) -> Option<usize> {
        let p = self.p;
        if self.light.shed.contains(&id) {
            return None;
        }
        if self.pruned.contains(id.as_str()) && p.pruned_at.get(&id).map_or(true, |at| p.age >= *at) {
            if let Some(parent) = parent {
                self.cuts.push(Cut { id, parent: parent.to_string(), start, delta, radius, tip });
            }
            return None;
        }
        let steered = self.tropism(&id, parent, delta);
        let mut end = add(start, *p.pinned.get(&id).unwrap_or(&steered));
        if let Some(wall) = p.wall {
            end[0] = end[0].min(0f64.max(wall - radius.max(tip)));
        }
        let clearance = radius.max(tip);
        if parent.is_some() {
            let mut fraction = 1.0f64;
            for volume in &self.obstacles {
                if let Some(entry) = entry_fraction(start, end, volume, clearance) {
                    fraction = fraction.min(0f64.max(entry - 0.0001));
                }
            }
            if fraction < 1.0 {
                end = between(start, end, fraction);
            }
        }
        let length = hypot(subtract(end, start));
        if length < 0.000001 {
            return None;
        }
        let angle = random(p.seed, &id, "bend") * 2.0 * PI;
        let amount = length * p.curvature * if parent.is_some() { 0.6 } else { 0.3 };
        let mut bend = match p.bends.get(&id) {
            Some(o) => {
                let size = hypot(*o);
                scale(*o, (length * 0.23 / if size == 0.0 { 1.0 } else { size }).min(1.0))
            }
            // Roots wander sideways over the ground instead of arching down.
            None if is_root(&id) => [angle.cos() * length * 0.12, 0.0, angle.sin() * length * 0.12],
            None => curve.map_or_else(
                || [angle.cos() * amount, if parent.is_some() { -amount * 0.55 } else { 0.0 }, angle.sin() * amount],
                |offset| scale(offset, length),
            ),
        };
        let sags = p.gravity > 0.0 && parent.is_some() && !p.bends.contains_key(&id) && !is_root(&id) && !is_drawn(&id) && p.form != "cactus";
        let chord = scale(subtract(end, start), 1.0 / length);
        let along_chord = |vector: Vec3| -> f64 {
            vector.iter().zip(chord).map(|(value, axis)| *value * axis).sum()
        };
        if sags {
            bend[1] -= p.gravity * length * 0.15 * flexibility(&id);
            bend = subtract(bend, scale(chord, along_chord(bend)));
        }
        if let Some(wall) = p.wall {
            bend[0] = bend[0].min(0f64.max(wall - radius - start[0].max(end[0])));
        }
        // Wall clipping can reintroduce a longitudinal bend. Keep the tangent advancing.
        if sags {
            bend = scale(bend, (length * 0.23 / along_chord(bend).abs()).min(1.0));
        }
        let mut item = Segment { id, parent: parent.map(str::to_string), start, end, bend, radius, tip, nodes: None };
        if p.spine_nodes > 1 {
            let edited = p.spines.get(&item.id);
            item.nodes = Some((0..(p.spine_nodes - 1) as usize).map(|k| {
                match edited.and_then(|nodes| nodes.get(k)) {
                    Some(node) => *node,
                    None => {
                        let mut node = [0.0; 3];
                        for (c, axis) in ["x", "y", "z"].iter().enumerate() {
                            let vertical = if c == 1 { 0.5 } else { 1.0 };
                            let damping = if parent.is_some() { 1.0 } else { 0.35 };
                            node[c] = (random(p.seed, &item.id, &format!("node-{}{}", k + 1, axis)) - 0.5) * 2.0 * p.gnarl * length
                                * vertical * damping;
                        }
                        node
                    }
                }
            }).collect());
        }
        if parent.is_some() && self.obstacles.iter().any(|v| entry_fraction(start, end, v, clearance + hypot(bend)).is_some()) {
            item.bend = [0.0; 3];
            if let Some(nodes) = &mut item.nodes {
                nodes.iter_mut().for_each(|n| *n = [0.0; 3]);
            }
        }
        self.segments.push(item);
        Some(self.segments.len() - 1)
    }

    /// Flowers and fruit at the shoot tips: every shoot of a soft stem, the terminal shoots of a woody plant, or a
    /// flowering stalk (scape) rising from a rosette. `clusters` > 1 adds sites spread down each shoot.
    /// Flowers open from maturity 0.5 and rest in autumn and winter; fruit ripens from 0.6 and shows in summer
    /// and autumn (both show when no season is set).
    fn reproduce(&mut self, trunk: Option<usize>) -> (Vec<Bloom>, Vec<Fruit>) {
        let p = self.p;
        let season = p.season.as_deref();
        let opening = ((p.age - 0.5) * 2.0).min(1.0);
        let ripening = ((p.age - 0.6) / 0.4).min(1.0);
        let flowering = p.inflorescence != "none" && opening > 0.0 && !matches!(season, Some("autumn") | Some("winter"));
        let fruiting = p.fruit != "none" && ripening > 0.0 && !matches!(season, Some("spring") | Some("winter"));
        if !flowering && !fruiting {
            return (Vec::new(), Vec::new());
        }
        let tips: Vec<usize> = match p.form.as_str() {
            "rosette" | "succulent" | "bulb" | "grass" => {
                // Flowering stalks: the first rises from the crown's centre, the rest from around it, leaning out.
                let Some(crown) = trunk.map(|index| self.segments[index].clone()) else { return (Vec::new(), Vec::new()) };
                let radius = crown.radius * 0.35;
                let around = if p.form == "grass" { p.clump * 0.4 } else { crown.radius };
                let mut stalks = Vec::new();
                for k in 0..p.stalks.max(1) {
                    let id = if k == 0 { "scape".to_string() } else { format!("scape-{}", k + 1) };
                    let heading = k as f64 * GOLDEN_ANGLE + random(p.seed, &id, "turn") * 2.0 * PI;
                    let reach = if k == 0 { 0.0 } else { around * random(p.seed, &id, "r").sqrt().max(0.3) };
                    let lean = if k == 0 { 0.0 } else { 0.12 + random(p.seed, &id, "lean") * 0.15 };
                    let start = add(crown.end, [heading.cos() * reach, 0.0, heading.sin() * reach]);
                    let shorter = if k == 0 { 0.0 } else { 0.15 * random(p.seed, &id, "length") };
                    let length = p.stalk_length * opening * (1.0 - shorter);
                    let rise = [heading.cos() * lean * length, length, heading.sin() * lean * length];
                    stalks.extend(self.segment(id, Some("trunk"), start, rise, radius, radius * 0.7));
                }
                stalks
            }
            "fern" => return (Vec::new(), Vec::new()),
            // Cacti flower at the top of every stem, arm, pad and offset.
            "cactus" => {
                let parents: HashSet<&str> = self.segments.iter().filter_map(|s| s.parent.as_deref()).collect();
                (0..self.segments.len()).filter(|&i| {
                    let item = &self.segments[i];
                    !parents.contains(item.id.as_str()) || (item.id == "trunk" && p.cactus_shape != "pads")
                }).collect()
            }
            // Palms flower and fruit at the crown, among the frond bases (coconuts, dates).
            "palm" => trunk.into_iter().collect(),
            "stem" | "climber" => (0..self.segments.len()).collect(),
            _ => {
                let parents: HashSet<&str> = self.segments.iter().filter_map(|s| s.parent.as_deref()).collect();
                (0..self.segments.len()).filter(|&i| {
                    let item = &self.segments[i];
                    !parents.contains(item.id.as_str()) && (item.parent.is_some() || self.segments.len() == 1)
                }).collect()
            }
        };
        // Sites: (id prefix, parent segment, point, outward axis, stalk radius). The first is the shoot tip and keeps
        // the shoot's own ID as prefix; the rest are lateral clusters spread down the shoot.
        let mut sites = Vec::new();
        for index in tips {
            let shoot = self.segments[index].clone();
            for c in 0..p.clusters.max(1) {
                if c == 0 {
                    sites.push((shoot.id.clone(), shoot.id.clone(), centerline(&shoot, 1.0), direction_at(&shoot, 1.0), shoot.tip));
                    continue;
                }
                let along = 1.0 - c as f64 / p.clusters as f64 * 0.85;
                let prefix = format!("{}/cluster-{}", shoot.id, c + 1);
                let direction = direction_at(&shoot, along);
                let heading = c as f64 * GOLDEN_ANGLE + random(p.seed, &prefix, "turn") * 2.0 * PI;
                let around = [heading.cos(), 0.0, heading.sin()];
                let outward = subtract(around, scale(direction, around.iter().zip(direction).map(|(a, b)| a * b).sum()));
                let outward = if hypot(outward) > 1e-6 { unit(outward) } else { [1.0, 0.0, 0.0] };
                let axis = tilt(outward, direction, PI / 4.0);
                let radius = shoot.radius + (shoot.tip - shoot.radius) * along;
                sites.push((prefix, shoot.id.clone(), centerline(&shoot, along), axis, radius * 0.5));
            }
        }
        let angle = p.flower_angle * PI / 180.0;
        let size = p.flower_size * opening;
        let style = Style { shape: p.flower_shape.clone(), depth: p.flower_depth, flare: p.flower_flare,
            opening: opening.max(0.0), lod: p.lod };
        let step = 1usize << p.lod.min(2);
        let mut blooms = Vec::new();
        let mut fruits = Vec::new();
        for (prefix, parent, point, axis, radius_at) in sites {
            if fruiting {
                let radius = p.fruit_size * 0.5 * (0.35 + 0.65 * ripening);
                let count = p.fruit_count.max(1);
                for k in 0..count {
                    let id = format!("{}/fruit-{}", prefix, k + 1);
                    let heading = k as f64 * GOLDEN_ANGLE + random(p.seed, &id, "turn") * 2.0 * PI;
                    let mut spread = if count > 1 { radius * 1.3 } else { 0.0 };
                    let mut drop = 0.0;
                    if p.form == "palm" {
                        // Palm fruit hangs in a ring around the trunk just under the frond bases.
                        spread = radius_at + radius;
                        drop = radius_at * 1.5 + radius;
                    }
                    let offset = [heading.cos() * spread, -drop, heading.sin() * spread];
                    // Fruit hangs below its site, swinging slightly outward; cones on upright shoots stand up.
                    let hang = if p.fruit == "cone" && axis[1] > 0.5 { axis } else { unit([offset[0] + axis[0] * 0.3, -1.0, offset[2] + axis[2] * 0.3]) };
                    let center = add(add(point, offset), scale(hang, radius * if p.fruit == "pod" { 2.6 } else { 1.15 }));
                    fruits.push(fruit(id, parent.clone(), &p.fruit, center, hang, radius, heading));
                }
            }
            if !flowering {
                continue;
            }
            let turn = random(p.seed, &prefix, "flower") * 2.0 * PI;
            let flower = |id: String, parent: &str, center: Vec3, normal: Vec3, size: f64| {
                bloom(id.clone(), parent.to_string(), center, normal, size, p.petals, p.florets >> p.lod.min(2), false,
                    random(p.seed, &id, "petal") * 2.0 * PI, &style)
            };
            match p.inflorescence.as_str() {
                "single" | "head" => {
                    let id = format!("{}/flower", prefix);
                    let normal = facing(axis, angle, turn);
                    let center = add(point, scale(axis, size * 0.04));
                    let head = p.inflorescence == "head";
                    let florets = if head { (p.florets >> p.lod.min(2)).max(1) } else { 0 };
                    blooms.push(bloom(id.clone(), parent.clone(), center, normal, size, p.petals, florets, head,
                        random(p.seed, &id, "petal") * 2.0 * PI, &style));
                }
                "spike" | "raceme" => {
                    let count = p.florets.max(1) as usize;
                    let length = count as f64 * p.floret_spacing * opening;
                    let radius = radius_at.max(p.flower_size * 0.03) * 0.9;
                    let Some(rachis) = self.segment(format!("{}/{}", prefix, p.inflorescence), Some(&parent), point,
                        scale(axis, length), radius, radius * 0.5) else { continue };
                    let rachis = self.segments[rachis].clone();
                    for k in (0..count).step_by(step) {
                        let along = (k as f64 + 0.5) / count as f64;
                        let base = centerline(&rachis, along);
                        let direction = direction_at(&rachis, along);
                        let heading = k as f64 * GOLDEN_ANGLE + turn;
                        let around = [heading.cos(), 0.0, heading.sin()];
                        let outward = unit(subtract(around, scale(direction, around.iter().zip(direction).map(|(a, b)| a * b).sum())));
                        let floret = size * (1.0 - 0.35 * along);
                        let id = format!("{}/flower-{}", rachis.id, k + 1);
                        if p.inflorescence == "spike" {
                            let center = add(base, scale(outward, rachis.radius + floret * 0.25));
                            blooms.push(flower(id, &rachis.id, center, tilt(outward, direction, angle), floret));
                        } else {
                            let reach = p.floret_spacing * 1.6 * opening;
                            let Some(stalk) = self.segment(format!("{}/pedicel-{}", rachis.id, k + 1), Some(&rachis.id), base,
                                scale(add(scale(outward, 0.8), scale(direction, 0.5)), reach), radius * 0.5, radius * 0.35) else { continue };
                            let stalk = self.segments[stalk].clone();
                            let end = centerline(&stalk, 1.0);
                            blooms.push(flower(id, &stalk.id, end, tilt(outward, direction, angle), floret));
                        }
                    }
                }
                "umbel" => {
                    let count = p.florets.max(1) as usize;
                    let reach = p.floret_spacing * 3.0 * opening;
                    let radius = radius_at.max(p.flower_size * 0.03) * 0.5;
                    for k in (0..count).step_by(step) {
                        let heading = k as f64 * GOLDEN_ANGLE + turn;
                        let around = [heading.cos(), 0.0, heading.sin()];
                        let outward = unit(subtract(around, scale(axis, around.iter().zip(axis).map(|(a, b)| a * b).sum())));
                        // Inner rays stand up along the axis, outer rays splay to ~55°, so the flowers form a dome.
                        let spread = 0.96 * ((k as f64 + 0.5) / count as f64).sqrt();
                        let ray = tilt(outward, axis, PI / 2.0 - spread);
                        let Some(stalk) = self.segment(format!("{}/ray-{}", prefix, k + 1), Some(&parent), point, scale(ray, reach),
                            radius, radius * 0.6) else { continue };
                        let stalk = self.segments[stalk].clone();
                        let end = centerline(&stalk, 1.0);
                        blooms.push(flower(format!("{}/flower", stalk.id), &stalk.id, end, facing(ray, angle, heading), size));
                    }
                }
                _ => {}
            }
        }
        let obstacles = &self.obstacles;
        let clear = |center: &Vec3| p.wall.map_or(true, |wall| center[0] <= wall) && !obstacles.iter().any(|v| {
            (0..3).all(|axis| center[axis] >= v.min[axis] && center[axis] <= v.max[axis])
        });
        blooms.retain(|b| clear(&b.center));
        fruits.retain(|f| clear(&f.center));
        (blooms, fruits)
    }

    /// Fern fronds: arching rachises from the crown, inner fronds shorter and more upright. Height is frond length.
    fn fronds(&mut self, crown: usize, length: f64) {
        let p = self.p;
        let crown = self.segments[crown].clone();
        let count = (p.branches as f64 * p.age).ceil() as u32;
        let base = p.leaf_angle * PI / 180.0;
        for i in 0..count {
            let id = format!("branch-{}", i + 1);
            let t = i as f64 / p.branches.max(1) as f64;
            let maturity = 1f64.min(p.branches as f64 * p.age - i as f64);
            let azimuth = i as f64 * GOLDEN_ANGLE + (random(p.seed, &id, "angle") - 0.5) * 0.4;
            let elevation = base + (PI * 0.45 - base).max(0.0) * 0.5 * t;
            let reach = length * (0.8 + 0.2 * random(p.seed, &id, "reach")) * (1.0 - 0.3 * t) * maturity;
            let start = add(crown.end, [azimuth.cos() * crown.radius * 0.5, 0.0, azimuth.sin() * crown.radius * 0.5]);
            let direction = [elevation.cos() * azimuth.cos(), elevation.sin(), elevation.cos() * azimuth.sin()];
            let radius = crown.radius * 0.45;
            self.segment(id, Some("trunk"), start, scale(direction, reach), radius, radius * 0.25);
        }
    }

    /// Cactus stems. Columnar: `branches` arms leave the trunk between a third and two thirds of its height, run out
    /// briefly and turn upward (saguaro). Globular: `branches` small offsets cluster around the base. Pads: `branches`
    /// flat pads, each growing from the upper edge of an earlier one (prickly pear). Young cacti have fewer.
    fn cactus(&mut self, trunk: usize) {
        let p = self.p;
        let trunk = self.segments[trunk].clone();
        let count = (p.branches as f64 * p.age).floor() as u32;
        let r = trunk.radius;
        let height = hypot(subtract(trunk.end, trunk.start));
        match p.cactus_shape.as_str() {
            "pads" => {
                let mut pads = vec![trunk.clone()];
                for i in 0..count {
                    let id = format!("branch-{}", i + 1);
                    let parent = pads[(i as usize) / 2].clone();
                    let azimuth = random(p.seed, &id, "angle") * 2.0 * PI;
                    let lean = (random(p.seed, &id, "lean") - 0.5) * 1.4;
                    let direction = unit([azimuth.cos() * lean.sin(), lean.cos().abs().max(0.4), azimuth.sin() * lean.sin()]);
                    let along = 0.8 + 0.15 * random(p.seed, &id, "along");
                    let start = centerline(&parent, along);
                    let size = 0.75 + 0.25 * random(p.seed, &id, "size");
                    if let Some(index) = self.segment(id, Some(parent.id.as_str()), start, scale(direction, height * size), r * size, r * size) {
                        self.segments[index].nodes = None;
                        self.segments[index].bend = [0.0; 3];
                        pads.push(self.segments[index].clone());
                    }
                }
            }
            "globular" => {
                for i in 0..count {
                    let id = format!("branch-{}", i + 1);
                    let azimuth = (i as f64 + random(p.seed, &id, "angle")) * 2.0 * PI / count.max(1) as f64;
                    let size = 0.35 + 0.25 * random(p.seed, &id, "size");
                    let out = [azimuth.cos(), 0.0, azimuth.sin()];
                    let start = add(scale(out, r * 0.9), [0.0, r * size * 0.3, 0.0]);
                    let delta = add(scale(out, r * size * 0.4), [0.0, height * size, 0.0]);
                    if let Some(index) = self.segment(id, Some("trunk"), start, delta, r * size, r * size) {
                        self.segments[index].nodes = None;
                        self.segments[index].bend = [0.0; 3];
                    }
                }
            }
            _ => {
                for i in 0..count {
                    let id = format!("branch-{}", i + 1);
                    let azimuth = i as f64 * GOLDEN_ANGLE + random(p.seed, &id, "angle") * 0.6;
                    let at = 0.35 + 0.3 * random(p.seed, &id, "height");
                    let out = [azimuth.cos(), 0.0, azimuth.sin()];
                    let radius = r * (0.6 + 0.15 * random(p.seed, &id, "size"));
                    let reach = r * 2.2 + radius;
                    let rise = height * (1.0 - at) * (0.45 + 0.4 * random(p.seed, &id, "rise"));
                    let start = add(centerline(&trunk, at), scale(out, r * 0.5));
                    // An arm is a short stub out to the side and an upright stem from its end (branch-N/twig-1).
                    let stub = add(scale(out, reach), [0.0, radius * 0.8, 0.0]);
                    if let Some(index) = self.segment(id.clone(), Some("trunk"), start, stub, radius, radius) {
                        self.segments[index].nodes = None;
                        self.segments[index].bend = [0.0; 3];
                        let elbow = add(self.segments[index].end, scale(out, -radius * 0.3));
                        let upright = format!("{}/twig-1", id);
                        if let Some(up) = self.segment(upright, Some(id.as_str()), elbow, [out[0] * radius * 0.3, rise, out[2] * radius * 0.3], radius, radius) {
                            self.segments[up].nodes = None;
                            self.segments[up].bend = [0.0; 3];
                        }
                    }
                }
            }
        }
    }

    /// Bamboo: `branches` culms from the clump (packed within `clump` metres, or spread over several times that when
    /// running), each a straight cane of `internodes` segments that leans outward and nods at the top. From the upper
    /// two thirds of the nodes, short side branches (`branch-N/twig-M`) alternate left and right and carry leaf sprays.
    fn bamboo(&mut self, base: usize, height: f64) {
        let p = self.p;
        let base = self.segments[base].clone();
        let count = (p.branches as f64 * (0.3 + 0.7 * p.age)).ceil().max(1.0) as u32;
        let spread = p.clump * 0.5 * if p.bamboo_habit == "running" { 4.0 } else { 1.0 };
        let radius = p.stem_diameter * 0.5 * (0.5 + 0.5 * p.age);
        for i in 0..count {
            let id = format!("branch-{}", i + 1);
            let heading = i as f64 * GOLDEN_ANGLE + random(p.seed, &id, "angle") * 0.8;
            let distance = spread * (random(p.seed, &id, "distance").sqrt() * 0.9 + if i == 0 { 0.0 } else { 0.1 });
            let out = [heading.cos(), 0.0, heading.sin()];
            // Younger, shorter culms grow around the tall ones.
            let tall = 0.65 + 0.35 * random(p.seed, &id, "height");
            let length = height * tall;
            let lean = 0.04 + 0.1 * random(p.seed, &id, "lean") + distance / height.max(0.1) * 0.8;
            let start = add(base.start, scale(out, distance));
            let delta = [out[0] * lean * length, length, out[2] * lean * length];
            let culm_radius = radius * (0.7 + 0.3 * tall);
            let Some(index) = self.segment(id.clone(), Some("trunk"), start, delta, culm_radius, culm_radius * 0.55) else { continue };
            // A straight cane whose upper part nods outward (curvature): one spine node pulls the middle back in line.
            let nod = length * p.curvature * 0.4;
            self.segments[index].bend = [out[0] * nod, -nod * 0.4, out[2] * nod];
            self.segments[index].nodes = Some(vec![[-out[0] * nod * 0.9, 0.0, -out[2] * nod * 0.9]]);
            let culm = self.segments[index].clone();
            let nodes = p.internodes.max(2);
            let first = nodes / 3;
            let twig = length * 0.12 * (0.6 + 0.4 * p.age);
            for k in first..nodes {
                let twig_id = format!("{}/twig-{}", id, k - first + 1);
                let along = k as f64 / nodes as f64;
                let point = centerline(&culm, along);
                let direction = direction_at(&culm, along);
                let side_angle = heading + if k % 2 == 0 { PI / 2.0 } else { -PI / 2.0 } + (random(p.seed, &twig_id, "turn") - 0.5) * 0.8;
                let side = [side_angle.cos(), 0.0, side_angle.sin()];
                let reach = twig * (1.0 - 0.5 * along);
                let up = add(scale(side, 0.75), scale(direction, 0.65));
                if let Some(t) = self.segment(twig_id, Some(id.as_str()), point, scale(unit(up), reach), culm_radius * 0.25, culm_radius * 0.12) {
                    self.segments[t].nodes = None;
                }
            }
        }
    }

    /// Palm crown: `branches` fronds of `frond_length` from the top of the trunk, the youngest near-vertical in the
    /// middle and older ones spreading and drooping outward (gravity arches them). Young palms carry fewer fronds.
    fn palm_fronds(&mut self, crown: usize) {
        let p = self.p;
        let crown = self.segments[crown].clone();
        let count = (p.branches as f64 * (0.4 + 0.6 * p.age)).ceil().max(1.0) as u32;
        let up = (p.leaf_angle * PI / 180.0).max(0.2);
        for i in 0..count {
            let id = format!("branch-{}", i + 1);
            let t = i as f64 / (count.max(2) - 1) as f64;
            let azimuth = i as f64 * GOLDEN_ANGLE + (random(p.seed, &id, "angle") - 0.5) * 0.4;
            // Fronds open from leafAngle above horizontal (the newest) to drooping below it (the oldest).
            let elevation = up - t * (up + 0.45);
            let reach = p.frond_length * (0.4 + 0.6 * p.age) * (0.85 + 0.15 * random(p.seed, &id, "reach")) * (0.7 + 0.3 * t.sqrt());
            let start = add(crown.end, [azimuth.cos() * crown.tip * 0.6, -crown.tip * t, azimuth.sin() * crown.tip * 0.6]);
            let direction = [elevation.cos() * azimuth.cos(), elevation.sin(), elevation.cos() * azimuth.sin()];
            let radius = crown.tip * 0.32;
            self.segment(id, Some("trunk"), start, scale(direction, reach), radius, radius * 0.2);
        }
    }

    /// Climber runners from the base: twining up a pole of `support_diameter` at the plant's base, or, when a wall is
    /// set, climbing the wall and wandering sideways across it. Height is the climb.
    fn runners(&mut self, base: usize, climb: f64) {
        let p = self.p;
        let base = self.segments[base].clone();
        let count = ((p.branches.max(1) as f64 * p.age).ceil() as u32).max(1);
        let radius = base.radius * 0.8;
        let pole = p.support_diameter * 0.5 + radius;
        let pitch = (p.support_diameter * 4.0).max(0.12);
        let start = base.end;
        for i in 0..count {
            let id = format!("branch-{}", i + 1);
            let maturity = 1f64.min(p.branches.max(1) as f64 * p.age - i as f64).max(0.2);
            let phase = i as f64 * 2.0 * PI / count as f64 + random(p.seed, &id, "angle") * 0.5;
            let rise = (climb - start[1]).max(0.01) * (0.75 + 0.25 * random(p.seed, &id, "reach")) * maturity;
            let drift = (random(p.seed, &id, "drift") - 0.5) * p.spread * rise * 0.8;
            let wall = p.wall;
            let path = |f: f64| -> Vec3 {
                match wall {
                    Some(w) => {
                        let face = (w - radius * 2.0).max(0.0);
                        let x = start[0] + (face - start[0]) * (f * 8.0).min(1.0);
                        let z = start[2] + drift * f + (f * PI * 3.0 + phase).sin() * rise * 0.05;
                        [x, start[1] + rise * f, z]
                    }
                    None => {
                        let angle = phase + 2.0 * PI * rise / pitch * f;
                        let out = pole * (f * 12.0).min(1.0);
                        [start[0] + angle.cos() * out, start[1] + rise * f, start[2] + angle.sin() * out]
                    }
                }
            };
            // With obstacle boxes in the scene (and no wall), runners crawl to the nearest box and climb it instead of a pole.
            if wall.is_none() && !self.obstacles.is_empty() && !p.pinned.contains_key(&id) {
                let boxes: Vec<(Vec3, Vec3)> = self.obstacles.iter().map(|v| (v.min, v.max)).collect();
                let sideways = (random(p.seed, &id, "drift") - 0.5) * 2.0 * p.spread.min(2.0) * 0.6;
                let wander = random(p.seed, &id, "wander") * 2.0 * PI;
                let walk = climb_path(start, rise * 1.4, &boxes, radius * 1.5 + 0.01, sideways, wander, phase);
                let Some(index) = self.segment(id, Some("trunk"), start, subtract(*walk.last().unwrap(), start), radius, radius * 0.5) else { continue };
                let runner = &mut self.segments[index];
                // segment() shortens shoots that would enter an obstacle; the walk goes around them, so its end stands.
                runner.end = *walk.last().unwrap();
                runner.bend = [0.0; 3];
                let (from, to) = (runner.start, runner.end);
                let count = 48usize;
                runner.nodes = Some((1..=count).map(|k| {
                    let f = k as f64 / (count + 1) as f64;
                    subtract(along_path(&walk, f), between(from, to, f))
                }).collect());
                // The smooth spine through the nodes can cut a box corner the walk went around: push such nodes out.
                for _ in 0..8 {
                    let mut moved = false;
                    for k in 0..=200 {
                        let f = k as f64 / 200.0;
                        let point = centerline(runner, f);
                        if let Some((_, normal, distance)) = nearest_surface(point, &boxes).filter(|n| n.2 < radius) {
                            let node = ((f * (count + 1) as f64).round() as usize).clamp(1, count) - 1;
                            let nodes = runner.nodes.as_mut().unwrap();
                            nodes[node] = add(nodes[node], scale(normal, radius - distance + 0.005));
                            moved = true;
                        }
                    }
                    if !moved {
                        break;
                    }
                }
                if p.graph.twigs == "branches" {
                    self.grow_twigs(index);
                }
                continue;
            }
            let Some(index) = self.segment(id, Some("trunk"), start, subtract(path(1.0), start), radius, radius * 0.5) else { continue };
            let turns = if wall.is_some() { 1.5 } else { rise / pitch };
            let count = ((turns * 8.0).ceil() as usize).clamp(4, 48);
            let runner = &mut self.segments[index];
            let (from, to) = (runner.start, runner.end);
            runner.bend = [0.0; 3];
            runner.nodes = Some((1..=count).map(|k| {
                let f = k as f64 / (count + 1) as f64;
                subtract(path(f), between(from, to, f))
            }).collect());
            if p.graph.twigs == "branches" {
                self.grow_twigs(index);
            }
        }
    }

    /// Growth factor from the light simulation: 1 in full light, down to 0.35 in deep shade.
    fn vigor(&self, id: &str) -> f64 {
        self.light.vigor.get(id).map_or(1.0, |light| 0.35 + 0.65 * light)
    }

    /// Each pruning cut sprouts two shoots from where the removed shoot started, turned to either side and
    /// raised toward vertical. They lengthen over 0.3 maturity after the cut, then carry twigs and leaves like
    /// any shoot. Cuts made on regrowth shoots regrow too.
    fn regrow(&mut self) {
        let p = self.p;
        if p.regrowth <= 0.0 {
            return;
        }
        let mut k = 0;
        while k < self.cuts.len() {
            let cut = self.cuts[k].clone();
            k += 1;
            let since = p.age - p.pruned_at.get(&cut.id).copied().unwrap_or(0.0);
            let size = hypot(cut.delta);
            if since <= 0.0 || size < 1e-9 || !self.segments.iter().any(|s| s.id == cut.parent) {
                continue;
            }
            let maturity = (since / 0.3).min(1.0);
            let raised = unit(add(scale(cut.delta, 1.0 / size), [0.0, 1.0, 0.0]));
            for n in 1..=2 {
                let id = format!("{}/regrowth-{}", cut.id, n);
                let turn = if n == 1 { 0.6 } else { -0.6 } + (random(p.seed, &id, "angle") - 0.5) * 0.4;
                let (c, s) = (turn.cos(), turn.sin());
                let direction = [raised[0] * c - raised[2] * s, raised[1], raised[0] * s + raised[2] * c];
                let length = size * p.regrowth * maturity * 0.75 * self.vigor(&id);
                let radius = (cut.radius * 0.45 * maturity.max(0.3)).max(cut.tip);
                let depth = id.matches('/').count() as u32;
                if let Some(index) = self.segment(id, Some(&cut.parent), cut.start, scale(direction, length), radius, cut.tip) {
                    if depth <= p.twig_depth && p.twigs > 0 {
                        self.grow_twigs(index);
                    }
                }
            }
        }
    }

    fn spatial_light(&self, start: Vec3, delta: Vec3) -> f64 {
        let end = add(start, delta);
        self.shades.iter().fold(1.0, |light, v| {
            if entry_fraction(start, end, v, 0.0).is_none() { light } else { light * (1.0 - v.strength.unwrap_or(0.5) * 0.9) }
        })
    }

    /// Woody roots: `roots` segments `root-N` leaving the trunk base, spread evenly with jitter and running out over
    /// the ground, half buried at their tips. Buttress starts them higher on the trunk. They carry no leaves, flowers
    /// or twigs, ignore tropisms, and can be pruned, pinned and bent like branches.
    fn roots(&mut self, trunk: usize, height: f64) {
        let p = self.p;
        let trunk_radius = self.segments[trunk].radius;
        let maturity = 0.35 + 0.65 * p.age;
        let count = p.roots.min(MAX_SURFACE_ROOTS);
        for i in 0..count {
            let id = format!("root-{}", i + 1);
            let angle = (i as f64 + 0.5 + (random(p.seed, &id, "angle") - 0.5) * 0.6) * 2.0 * PI / f64::from(count);
            let radius = trunk_radius * p.root_size * (0.8 + 0.4 * random(p.seed, &id, "size"));
            let length = (trunk_radius * 9.0).min(height * 0.5) * p.root_spread * maturity * (0.7 + 0.6 * random(p.seed, &id, "reach"));
            let (x, z) = (angle.cos(), angle.sin());
            // The base sits inside the trunk's flare, higher for buttresses; the tip lies at ground level.
            let rise = radius * 0.7 + p.buttress * trunk_radius * 1.5;
            let start = [x * trunk_radius * 0.15, rise, z * trunk_radius * 0.15];
            let delta = [x * length, -rise, z * length];
            if let Some(index) = self.segment(id.clone(), Some("trunk"), start, delta, radius, radius * 0.25) {
                // Two sideways wiggles keep roots from running dead straight; edited spines win.
                if p.spines.get(&id).is_none() {
                    let side = [-z, 0.0, x];
                    self.segments[index].nodes = Some((0..2).map(|k| {
                        scale(side, (random(p.seed, &id, &format!("wiggle-{}", k)) - 0.5) * 0.25 * length)
                    }).collect());
                } else if let Some(nodes) = p.spines.get(&id) {
                    self.segments[index].nodes = Some(nodes.clone());
                }
            }
        }
    }

    fn underground_roots(&mut self, trunk: usize) {
        let p = self.p;
        let radius = self.segments[trunk].radius;
        let depth = p.root_depth * (0.35 + 0.65 * p.age);
        let count = p.underground_roots.min(32);
        for i in 0..count {
            // Below-ground IDs are independent of the number of surface roots.
            let id = format!("root-{}", i + MAX_SURFACE_ROOTS + 1);
            let angle = (f64::from(i) + random(p.seed, &id, "angle") * 0.6) * 2.0 * PI / f64::from(count);
            let down = depth * (0.65 + random(p.seed, &id, "depth") * 0.35);
            let reach = depth * (0.35 + random(p.seed, &id, "spread") * 0.65);
            let thickness = radius.min(depth * 0.1) * if p.form == "woody" { 0.38 } else { 0.22 };
            let start = [0.0, thickness * 0.5, 0.0];
            let delta = [angle.cos() * reach, -down - start[1], angle.sin() * reach];
            self.segment(id, Some("trunk"), start, delta, thickness, thickness * 0.12);
        }
    }

    fn grow_drawn_branches(&mut self, layered: bool) {
        let p = self.p;
        let mut budget = 16000;
        for stroke in p.drawn_branches.iter().take(64) {
            let Some(parent) = self.segments.iter().find(|item| item.id == stroke.parent) else { continue };
            let Some((&tip, points)) = stroke.points.split_last() else { continue };
            let start = centerline(parent, stroke.attachment.clamp(0.0, 1.0));
            let id = &stroke.id;
            let Some(index) = self.segment_with_curve(id.clone(), Some(&stroke.parent), start, tip,
                stroke.radius, stroke.radius * 0.12, Some([0.0; 3])) else { continue };
            let item = &mut self.segments[index];
            let expected = p.pinned.get(id).copied().unwrap_or(tip);
            if hypot(subtract(item.end, add(start, expected))) < 1e-7 {
                let original = item.nodes.take();
                item.nodes = p.spines.get(id).cloned().or_else(|| (!points.is_empty()).then(|| {
                    points.iter().take(5).enumerate().map(|(i, point)| {
                        subtract(*point, scale(tip, (i + 1) as f64 / stroke.points.len() as f64))
                    }).collect()
                }));
                if (0..12).any(|i| {
                    let a = centerline(item, i as f64 / 12.0);
                    let b = centerline(item, (i + 1) as f64 / 12.0);
                    self.obstacles.iter().any(|obstacle| entry_fraction(a, b, obstacle, stroke.radius).is_some())
                }) {
                    item.nodes = original;
                }
            }
            if p.graph.twigs == "branches" {
                if layered {
                    self.grow_branch_level(index, 1, &mut budget);
                } else {
                    self.grow_twigs(index);
                }
            }
        }
    }

    fn grow_branch_level(&mut self, parent_index: usize, depth: usize, budget: &mut usize) {
        let p = self.p;
        let Some(level) = p.branch_levels.get(depth).filter(|_| depth < 4) else { return };
        let parent = self.segments[parent_index].clone();
        let parent_length = hypot(subtract(parent.end, parent.start));
        let base = if depth == 0 { p.crown_base } else { 0.18 };
        let phase = random(p.seed, &parent.id, "branch-level-phase") * 2.0 * PI;
        let count = level.count.min(200);
        let grown = f64::from(count) * p.age;
        let angle = level.angle.to_radians();
        let half_turn = level.curvature.to_radians() * 0.5;
        for n in 0..grown.ceil() as u32 {
            if *budget == 0 {
                break;
            }
            *budget -= 1;
            let i = n + 1;
            let id = if parent.id == "trunk" { format!("branch-{i}") } else { format!("{}/twig-{i}", parent.id) };
            let fraction = (f64::from(n) + 0.5) / f64::from(count);
            let position = base + (0.95 - base) * fraction;
            let start = centerline(&parent, position);
            let tangent = direction_at(&parent, position);
            let reference = if tangent[1].abs() < 0.95 { [0.0, 1.0, 0.0] } else { [1.0, 0.0, 0.0] };
            let side = unit(cross(tangent, reference));
            let front = cross(side, tangent);
            let turn = phase + f64::from(n) * level.rotation.to_radians();
            let radial = add(scale(front, turn.cos()), scale(side, turn.sin()));
            let chord_angle = angle - half_turn;
            let chord = add(scale(tangent, chord_angle.cos()), scale(radial, chord_angle.sin()));
            let normal = add(scale(tangent, chord_angle.sin()), scale(radial, -chord_angle.cos()));
            // The quadratic centerline has endpoint slopes of four times the bend.
            let bend = scale(normal, -0.25 * half_turn.tan());
            let profile = match (depth, p.branch_profile.as_deref()) {
                (0, None | Some("classic")) => 1.0 - 0.72 * fraction * fraction,
                (0, Some(shape)) => 0.2 + 0.8 * crate::colonize::crown_radius_fraction(shape, fraction),
                _ => 1.0 - 0.65 * fraction,
            };
            let maturity = (grown - f64::from(n)).min(1.0);
            let arc_to_chord = if half_turn == 0.0 { 1.0 } else { half_turn.sin() / half_turn };
            let length = parent_length * level.length * profile * maturity * arc_to_chord * self.vigor(&id);
            let delta = scale(chord, length);
            let delta = scale(delta, self.spatial_light(start, delta));
            let local_radius = parent.radius + (parent.tip - parent.radius) * position;
            let radius = (local_radius * level.length.sqrt() * 0.8).min(hypot(delta) * 0.15);
            let tip = radius * (1.0 - 0.99 * level.taper);
            if let Some(child) = self.segment_with_curve(id, Some(&parent.id), start, delta, radius, tip, Some(bend)) {
                if p.graph.twigs == "branches" {
                    self.grow_branch_level(child, depth + 1, budget);
                }
            }
        }
    }

    fn grow_fork(&mut self, trunk: usize, height: f64, angle: f64, tip: f64, budget: &mut usize) {
        let start = self.segments[trunk].end;
        let radius = self.segments[trunk].tip * std::f64::consts::FRAC_1_SQRT_2;
        let turn = random(self.p.seed, "trunk", "fork-rotation") * 2.0 * PI;
        let reach = height * (angle.to_radians() * 0.5).tan();
        let lateral = [turn.cos() * reach, 0.0, turn.sin() * reach];
        for (i, sign) in [(1, 1.0), (2, -1.0)] {
            let delta = add([0.0, height, 0.0], scale(lateral, sign));
            let id = format!("branch-{i}");
            if let Some(child) = self.segment(id, Some("trunk"), start, delta, radius, tip.min(radius)) {
                self.grow_branch_level(child, 0, budget);
            }
        }
    }

    fn grow_twigs(&mut self, parent_index: usize) {
        let p = self.p;
        let parent = self.segments[parent_index].clone();
        let axis = subtract(parent.end, parent.start);
        let from_trunk = parent.parent.is_none();
        let heading = axis[2].atan2(axis[0]);
        for n in 0..p.twigs as usize {
            let position = [0.38, 0.61, 0.8][n];
            let id = format!("{}/twig-{}", parent.id, n + 1);
            let jitter = random(p.seed, &id, "angle");
            let turn = if from_trunk {
                n as f64 * GOLDEN_ANGLE + jitter * 0.6
            } else {
                let sign = if n % 2 == 1 { -1.0 } else { 1.0 };
                heading + sign * (0.55 + jitter * 0.5)
            };
            let start = centerline(&parent, position);
            let mut length = hypot(axis) * (1.0 - position) * if from_trunk { 0.24 * p.age } else { 0.72 };
            if p.form == "climber" {
                // Climber side shoots are short relative to their long runners.
                length *= 0.25;
            }
            length *= self.vigor(&id);
            length *= self.spatial_light(start, [turn.cos() * length, length * 0.55, turn.sin() * length]);
            let rise = length * 0.55;
            let depth = id.matches('/').count() as u32;
            let (radius, tip) = if p.form == "woody" {
                (parent.radius * (1.0 - position) * 0.6, parent.radius * 0.045)
            } else {
                (parent.radius * 0.7, parent.radius * 0.4)
            };
            let twig = self.segment(id, Some(&parent.id), start, [turn.cos() * length, rise, turn.sin() * length], radius, tip);
            if let Some(index) = twig {
                if depth < p.twig_depth {
                    self.grow_twigs(index);
                }
            }
        }
    }
}

/// Leaf card for herbaceous forms: base at `center`, pointing along `azimuth` and raised `elevation` radians
/// above horizontal, `width` wide as a fraction of `length`, arched at the middle and drooping at the tip.
fn herb_card(center: Vec3, azimuth: f64, elevation: f64, length: f64, width: f64, ground: bool) -> [Vec3; 4] {
    let direction = [elevation.cos() * azimuth.cos(), elevation.sin(), elevation.cos() * azimuth.sin()];
    let side = scale([-azimuth.sin(), 0.0, azimuth.cos()], width * 0.5 * length);
    let lift = [0.0, length * 0.08 * elevation.cos(), 0.0];
    let middle = add(add(center, scale(direction, length * 0.45)), lift);
    let mut points = [
        center,
        add(middle, side),
        add(add(center, scale(direction, length)), [0.0, -length * 0.12 * elevation.cos(), 0.0]),
        subtract(middle, side),
    ];
    if ground {
        points.iter_mut().for_each(|point| point[1] = point[1].max(0.0));
    }
    points
}

/// Light reaching each shoot's tip (0-1) along the light direction: foliage clusters at other shoot tips in
/// front of it (self-shading) and neighbouring plant crowns ("neighbor" volumes, given at maturity `final_age`
/// and scaled down for younger steps) both block it.
fn illumination(p: &Project, segments: &[Segment], neighbors: &[&Volume], final_age: f64) -> Vec<(String, f64)> {
    let (azimuth, elevation) = (p.light_azimuth * PI / 180.0, p.light_elevation * PI / 180.0);
    let sun = [elevation.cos() * azimuth.cos(), elevation.sin(), elevation.cos() * azimuth.sin()];
    let dot = |a: Vec3, b: Vec3| a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    let height = p.height * (0.25 + 0.75 * p.age);
    let reach = (p.leaf_size * 1.5).max(height * 0.03);
    let shoots: Vec<&Segment> = segments.iter().filter(|s| s.parent.is_some()).collect();
    let growth = (0.25 + 0.75 * p.age) / (0.25 + 0.75 * final_age);
    let crowns: Vec<(Vec3, Vec3, f64)> = neighbors.iter().map(|v| {
        let center = [(v.min[0] + v.max[0]) * 0.5, v.min[1], (v.min[2] + v.max[2]) * 0.5];
        let min = [center[0] + (v.min[0] - center[0]) * growth, v.min[1], center[2] + (v.min[2] - center[2]) * growth];
        let max = [center[0] + (v.max[0] - center[0]) * growth, v.min[1] + (v.max[1] - v.min[1]) * growth,
            center[2] + (v.max[2] - center[2]) * growth];
        (min, max, v.strength.unwrap_or(0.7))
    }).collect();
    shoots.iter().map(|shoot| {
        let tip = shoot.end;
        let blocking = shoots.iter().filter(|other| {
            let v = subtract(other.end, tip);
            let along = dot(v, sun);
            along > reach * 0.5 && dot(v, v) - along * along < reach * reach
        }).count();
        let mut light = (-p.self_shading * 0.5 * blocking as f64).exp();
        for (min, max, strength) in &crowns {
            // Slab test along the ray tip + t * sun, t >= 0.
            let (mut enter, mut leave) = (0f64, f64::INFINITY);
            for axis in 0..3 {
                if sun[axis].abs() < 1e-12 {
                    if tip[axis] < min[axis] || tip[axis] > max[axis] {
                        leave = -1.0;
                    }
                    continue;
                }
                let (a, b) = ((min[axis] - tip[axis]) / sun[axis], (max[axis] - tip[axis]) / sun[axis]);
                enter = enter.max(a.min(b));
                leave = leave.min(a.max(b));
            }
            if leave > enter {
                let depth = ((max[0] - min[0]).min(max[2] - min[2]) * 0.5).max(1e-6);
                light *= 1.0 - 0.9 * strength * ((leave - enter) / depth).min(1.0);
            }
        }
        (shoot.id.clone(), light)
    }).collect()
}

/// Grows the plant. With self-shading or neighbouring crowns, growth runs in six steps up to the project's
/// maturity: each step measures the light on every shoot of the previous one, shoots grow in proportion to it,
/// and branches and twigs left in deep shade (light below 0.15) are shed for good. Deterministic for a seed.
pub fn grow(p: &Project) -> Tree {
    const STEPS: u32 = 6;
    let neighbors: Vec<&Volume> = p.volumes.iter().filter(|v| v.kind == "neighbor").collect();
    let mut light = Light::default();
    if (p.self_shading > 0.0 || !neighbors.is_empty()) && p.age > 0.0 {
        light.skeleton = true;
        for k in 1..STEPS {
            let mut step = p.clone();
            step.age = p.age * k as f64 / STEPS as f64;
            let tree = grow_with(&step, &light);
            for (id, value) in illumination(&step, &tree.segments, &neighbors, p.age) {
                if value < 0.15 && (id.starts_with("branch-") || id.starts_with("trunk/")) {
                    light.shed.insert(id.clone());
                }
                light.vigor.insert(id, value);
            }
        }
        light.skeleton = false;
    }
    grow_with(p, &light)
}

fn grow_with(p: &Project, light: &Light) -> Tree {
    let height = p.height * (0.25 + 0.75 * p.age);
    let herb = p.form != "woody";
    // Crown forms grow leaves (or fronds) from a short basal crown instead of branches.
    let crowned = matches!(p.form.as_str(), "rosette" | "succulent" | "bulb" | "grass" | "fern");
    let mut g = Grower {
        p,
        obstacles: p.volumes.iter().filter(|v| v.kind == "obstacle").collect(),
        shades: p.volumes.iter().filter(|v| v.kind == "shade").collect(),
        pruned: p.pruned.iter().map(String::as_str).collect(),
        segments: Vec::new(),
        light,
        cuts: Vec::new(),
    };
    // Herbaceous stems keep a nearly constant, user-set diameter; a rosette's "trunk" is its short basal crown.
    let (trunk_radius, trunk_tip) = if p.form == "bamboo" {
        // The trunk is only the rhizome knot the culms rise from.
        let radius = p.stem_diameter * 0.6;
        (radius, radius)
    } else if p.form == "cactus" {
        // stemDiameter is the stem (or pad width): constant along the stem, which ends in a dome.
        let radius = p.stem_diameter * 0.5 * (0.5 + 0.5 * p.age);
        (radius, radius)
    } else if p.form == "palm" {
        // A palm trunk is nearly cylindrical: stemDiameter at the base, a little narrower under the crown.
        let radius = p.stem_diameter * 0.5 * (0.45 + 0.55 * p.age);
        (radius, radius * 0.8)
    } else if herb {
        // A bulb's stemDiameter is the bulb itself; its neck is about a third as wide.
        let radius = p.stem_diameter * 0.5 * (0.5 + 0.5 * p.age) * if p.form == "bulb" { 0.35 } else { 1.0 };
        (radius, radius * if crowned { 0.9 } else { 0.55 })
    } else if p.crown == "colonization" {
        // The bare trunk ends as thick as the crown it carries (the pipe model continues from it).
        (height * 0.028, height * 0.028 * 0.8)
    } else {
        (height * 0.028, height * 0.002)
    };
    // A fern's height is its frond length and a climber's its climb, so their own stems stay short.
    let trunk_height = match p.form.as_str() {
        "fern" => p.stem_diameter.max(0.005),
        "bamboo" => p.stem_diameter * 0.6,
        // Prickly-pear pads are about one and a half times as long as they are wide.
        "cactus" if p.cactus_shape == "pads" => p.stem_diameter * 1.4 * (0.5 + 0.5 * p.age),
        "climber" => (height * 0.06).min(0.15),
        // A space-colonization crown grows from the top of a bare trunk at the crown base.
        "woody" if p.crown == "colonization" => (height * p.crown_base).max(height * 0.05),
        _ => height,
    };
    let colonized = p.form == "woody" && p.crown == "colonization";
    let layered = p.form == "woody" && !colonized && !p.branch_levels.is_empty();
    let fork = p.trunk_fork.as_ref().filter(|_| layered && p.graph.branches == "trunk");
    let fork_height = fork.map_or(trunk_height, |fork| trunk_height * fork.height);
    let tip_at_fork = trunk_radius + (trunk_tip - trunk_radius) * (fork_height / trunk_height);
    let tip = if fork.is_some() { tip_at_fork } else { trunk_tip };
    let trunk = g.segment("trunk".into(), None, [0.0; 3], [0.0, fork_height, 0.0], trunk_radius, tip);
    let generic = !crowned && !matches!(p.form.as_str(), "climber" | "palm" | "cactus" | "bamboo") && !colonized && !layered;
    if layered && p.graph.branches == "trunk" {
        if let Some(index) = trunk {
            let mut budget = 16000;
            if let Some(fork) = fork {
                g.grow_fork(index, trunk_height - fork_height, fork.angle, trunk_tip, &mut budget);
            } else {
                g.grow_branch_level(index, 0, &mut budget);
            }
        }
    }
    let branch_count = if p.graph.branches == "trunk" && generic { (p.branches as f64 * p.age).ceil() as u32 } else { 0 };
    if colonized && p.graph.branches == "trunk" {
        if let Some(index) = trunk {
            // The crown grows from the top of the trunk; segments under pruned IDs are dropped with their children.
            let top = centerline(&g.segments[index], 1.0);
            let crown = crate::colonize::crown(p, top, height, trunk_tip, &g.obstacles, &g.shades);
            for item in crown {
                let pruned = g.pruned.iter().any(|id| item.id == *id || item.id.starts_with(&format!("{}/", id)));
                if !pruned {
                    g.segments.push(item);
                }
            }
        }
    }
    for i in 0..branch_count {
        let id = format!("branch-{}", i + 1);
        let fraction = i as f64 / 1f64.max(p.branches as f64 - 1.0);
        let angle = i as f64 * GOLDEN_ANGLE + (random(p.seed, &id, "angle") - 0.5) * 0.6;
        let maturity = 1f64.min(p.branches as f64 * p.age - i as f64);
        let light = 1.0 - p.shade * 0.8 * 0f64.max(angle.cos());
        let mut reach = height * p.spread * (0.3 - 0.23 * fraction) * (0.8 + random(p.seed, &id, "reach") * 0.4) * light * maturity
            * g.vigor(&id);
        // The trunk is never pruned or clipped, so it always exists here.
        let start = centerline(&g.segments[trunk.expect("trunk")], 0.34 + 0.59 * fraction);
        reach *= g.spatial_light(start, [angle.cos() * reach, reach * 0.5, angle.sin() * reach]);
        let radius = if herb { trunk_radius * 0.65 } else { reach * 0.05 };
        let rise = reach * (0.35 + random(p.seed, &id, "rise") * 0.4);
        let branch = g.segment(id, Some("trunk"), start, [angle.cos() * reach, rise, angle.sin() * reach], radius, radius * 0.12);
        if let Some(index) = branch {
            if p.graph.twigs == "branches" {
                g.grow_twigs(index);
            }
        }
    }
    if p.graph.twigs == "trunk" && p.age > 0.0 && generic {
        if let Some(index) = trunk {
            g.grow_twigs(index);
        }
    }
    let mut bodies = Vec::new();
    if let Some(index) = trunk {
        match p.form.as_str() {
            "fern" if p.graph.branches == "trunk" => g.fronds(index, height),
            "climber" if p.graph.branches == "trunk" => g.runners(index, height),
            "palm" if p.graph.branches == "trunk" => g.palm_fronds(index),
            "bamboo" if p.graph.branches == "trunk" => g.bamboo(index, height),
            "cactus" => {
                // A cactus trunk stands straight; its arms and pads carry the character.
                g.segments[index].nodes = None;
                g.segments[index].bend = [0.0; 3];
                if p.graph.branches == "trunk" {
                    g.cactus(index);
                }
            }
            "bulb" => {
                // The bulb sits just below ground with its neck (the crown) rising from it.
                let radius = p.stem_diameter * 0.5 * (0.6 + 0.4 * p.age);
                bodies.push(fruit("bulb".into(), "trunk".into(), "bulb", [0.0, -radius * 0.95, 0.0], [0.0, -1.0, 0.0], radius,
                    random(p.seed, "bulb", "turn") * 2.0 * PI));
            }
            _ => {}
        }
    }

    g.grow_drawn_branches(layered);
    g.regrow();
    if light.skeleton {
        return Tree { segments: g.segments, leaves: Vec::new(), flowers: Vec::new(), fruit: Vec::new(), bodies };
    }

    let season = p.season.as_ref().and_then(|name| p.seasons.get(name));
    let parents: HashSet<String> = g.segments.iter().filter_map(|s| s.parent.clone()).collect();
    let obstacles = g.obstacles.clone();
    let boxes: Vec<(Vec3, Vec3)> = obstacles.iter().map(|v| (v.min, v.max)).collect();
    let mut leaves = Vec::new();
    let keep = |points: &[Vec3; 4]| {
        p.wall.map_or(true, |wall| points.iter().all(|pt| pt[0] <= wall)) && !obstacles.iter().any(|v| overlaps_card(points, v))
    };
    let shown = |id: &str| season.map_or(true, |profile| profile.coverage >= 1.0 || random(p.seed, id, "season") < profile.coverage);
    let season_scale = season.map_or(1.0, |profile| profile.leaf_scale);
    let elevation = p.leaf_angle * PI / 180.0;
    if herb {
        let size = p.leaf_size * season_scale * (0.4 + 0.6 * p.age);
        if matches!(p.form.as_str(), "rosette" | "succulent" | "bulb") {
            // Outer leaves are longest and flattest; inner leaves emerge higher on the crown, shorter and more upright.
            // Succulents stack their leaves along the whole crown, so tall crowns make columns (aloe, aeonium).
            let (first, span) = if p.form == "succulent" { (0.02, 0.96) } else { (0.15, 0.8) };
            if let (Some(crown), true) = (trunk.map(|index| &g.segments[index]), p.graph.leaves != "none") {
                let count = p.leaves.max(1) as f64;
                let mut i = 0u32;
                while i < p.leaves {
                    let id = format!("trunk/leaf-{}", i);
                    let t = i as f64 / count;
                    let azimuth = i as f64 * GOLDEN_ANGLE + random(p.seed, &id, "turn") * 0.5;
                    let base = add(centerline(crown, first + span * t), [azimuth.cos() * crown.radius, 0.0, azimuth.sin() * crown.radius]);
                    let tilt = elevation + (PI * 0.47 - elevation).max(0.0) * 0.7 * t;
                    let points = herb_card(base, azimuth, tilt, size * (1.0 - 0.55 * t), p.leaf_width, true);
                    if shown(&id) && keep(&points) {
                        leaves.push(Leaf::new(p, id, "trunk".into(), points));
                    }
                    i += 1 << p.lod;
                }
            }
        } else if p.form == "grass" {
            // Blades rise from random points in the clump, leaning outward; inner blades stand more upright.
            if let (Some(crown), true) = (trunk.map(|index| &g.segments[index]), p.graph.leaves != "none") {
                let reach = p.clump * 0.5;
                let mut i = 0u32;
                while i < p.leaves {
                    let id = format!("trunk/leaf-{}", i);
                    let distance = reach * random(p.seed, &id, "r").sqrt();
                    let around = random(p.seed, &id, "a") * 2.0 * PI;
                    let base = [crown.start[0] + around.cos() * distance, 0.0, crown.start[2] + around.sin() * distance];
                    let azimuth = around + (random(p.seed, &id, "turn") - 0.5) * 1.2;
                    let inner = if reach > 0.0 { 1.0 - distance / reach } else { 1.0 };
                    let tilt = (elevation + (random(p.seed, &id, "tilt") - 0.5) * 0.5 + inner * 0.3).clamp(0.05, PI / 2.0 - 0.02);
                    let points = herb_card(base, azimuth, tilt, size * (0.65 + 0.35 * random(p.seed, &id, "length")), p.leaf_width, true);
                    if shown(&id) && keep(&points) {
                        leaves.push(Leaf::new(p, id, "trunk".into(), points));
                    }
                    i += 1 << p.lod;
                }
            }
        } else if p.form == "palm" && p.frond_type == "fan" {
            // Fan palms: a bare stalk ending in a fan of strap segments radiating from its tip.
            for frond in g.segments.iter().filter(|s| s.parent.as_deref() == Some("trunk")) {
                if p.graph.leaves == "none" {
                    break;
                }
                let direction = direction_at(frond, 1.0);
                let level = cross(direction, [0.0, 1.0, 0.0]);
                let side = if hypot(level) > 1e-6 { unit(level) } else { [1.0, 0.0, 0.0] };
                let normal = unit(cross(side, direction));
                let spread = PI * 1.1;
                let count = p.leaves.max(1);
                let mut k = 0u32;
                while k < count {
                    let id = format!("{}/leaf-{}", frond.id, k);
                    let a = -spread / 2.0 + spread * (k as f64 + 0.5) / count as f64;
                    // Segments fold slightly up from the stalk and are longest in the middle of the fan.
                    let out = unit(add(add(scale(direction, a.cos()), scale(side, a.sin())), scale(normal, 0.15)));
                    let length = size * (1.0 - 0.35 * (a / (spread / 2.0)).abs());
                    let across = unit(cross(normal, out));
                    let half = length * p.leaf_width * 0.5;
                    let base = frond.end;
                    let middle = add(base, scale(out, length * 0.5));
                    let points = [base, add(middle, scale(across, half)), add(base, scale(out, length)), subtract(middle, scale(across, half))];
                    if shown(&id) && keep(&points) {
                        leaves.push(Leaf::new(p, id, frond.id.clone(), points));
                    }
                    k += 1 << p.lod;
                }
            }
        } else if p.form == "fern" || p.form == "palm" {
            // Each frond carries opposite pairs of leaflets (pinnae), longest below the middle and tapering to the tip.
            for frond in g.segments.iter().filter(|s| s.parent.as_deref() == Some("trunk")) {
                if p.graph.leaves == "none" {
                    break;
                }
                let mut k = 0u32;
                while k < p.leaves {
                    let along = 0.08 + 0.9 * (k as f64 + 0.5) / p.leaves as f64;
                    let center = centerline(frond, along);
                    let direction = direction_at(frond, along);
                    let level = cross(direction, [0.0, 1.0, 0.0]);
                    let side = if hypot(level) > 1e-6 { unit(level) } else { [1.0, 0.0, 0.0] };
                    let normal = unit(cross(side, direction));
                    let length = size * (PI * (0.1 + 0.9 * along)).sin().powf(0.6) * (1.0 - 0.4 * along);
                    for (j, sign) in [(0u32, 1.0f64), (1, -1.0)] {
                        let id = format!("{}/leaf-{}", frond.id, 2 * k + j);
                        let out = unit(add(scale(side, sign * 0.87), scale(direction, 0.5)));
                        let across = unit(cross(normal, out));
                        let half = length * p.leaf_width * 0.5;
                        let base = add(center, scale(out, frond.radius));
                        let middle = add(base, scale(out, length * 0.5));
                        let points = [base, add(middle, scale(across, half)), add(base, scale(out, length)), subtract(middle, scale(across, half))];
                        if shown(&id) && keep(&points) {
                            leaves.push(Leaf::new(p, id, frond.id.clone(), points));
                        }
                    }
                    k += 1 << p.lod;
                }
            }
        } else if p.form == "bamboo" {
            // Leaf sprays: each side branch ends in a fan of drooping lanceolate leaves.
            for twig in g.segments.iter().filter(|s| s.id.contains("/twig-")) {
                if p.graph.leaves == "none" {
                    break;
                }
                let direction = direction_at(twig, 1.0);
                let level = cross(direction, [0.0, 1.0, 0.0]);
                let side = if hypot(level) > 1e-6 { unit(level) } else { [1.0, 0.0, 0.0] };
                let count = p.leaves.max(1);
                let mut k = 0u32;
                while k < count {
                    let id = format!("{}/leaf-{}", twig.id, k);
                    let at = 0.35 + 0.65 * (k as f64 + 0.5) / count as f64;
                    let base = centerline(twig, at);
                    let swing = (k as f64 / count.max(2) as f64 - 0.5) * 2.4 + (random(p.seed, &id, "turn") - 0.5) * 0.4;
                    let droop = elevation.min(0.6) - 0.5 - 0.3 * random(p.seed, &id, "droop");
                    let out = unit(add(add(scale(direction, swing.cos()), scale(side, swing.sin())), [0.0, droop, 0.0]));
                    let normal = unit(cross(cross(out, [0.0, 1.0, 0.0]), out));
                    let normal = if hypot(normal) > 0.5 { normal } else { [0.0, 1.0, 0.0] };
                    let across = unit(cross(normal, out));
                    let length = size * (0.75 + 0.25 * random(p.seed, &id, "size"));
                    let half = length * p.leaf_width * 0.5;
                    let middle = add(base, scale(out, length * 0.5));
                    let points = [base, add(middle, scale(across, half)), add(base, scale(out, length)), subtract(middle, scale(across, half))];
                    if shown(&id) && keep(&points) {
                        leaves.push(Leaf::new(p, id, twig.id.clone(), points));
                    }
                    k += 1 << p.lod;
                }
            }
        } else if p.graph.leaves != "none" && p.form != "cactus" {
            // Soft stems and climbers carry leaves at nodes along the shoots the Leaves source selects.
            // On climbers, leaves is the count along the longest runner; shorter shoots carry proportionally fewer.
            let longest = g.segments.iter().map(|item| hypot(subtract(item.end, item.start))).fold(1e-9, f64::max);
            let stem_parents: HashSet<&str> = g.segments.iter().filter_map(|s| s.parent.as_deref()).collect();
            for item in &g.segments {
                let source = if item.id == "trunk" { "trunk" } else if item.id.contains('/') { "twigs" } else { "branches" };
                let is_tip = !stem_parents.contains(item.id.as_str());
                if p.graph.leaves != "all" && p.graph.leaves != source && !(p.graph.leaves == "tips" && is_tip) {
                    continue;
                }
                let count = if p.form == "climber" {
                    ((p.leaves as f64 * hypot(subtract(item.end, item.start)) / longest).ceil() as u32).min(p.leaves)
                } else {
                    p.leaves
                };
                let mut i = 0u32;
                while i < count {
                    let id = format!("{}/leaf-{}", item.id, i);
                    let (fraction, turn) = arrangement(&p.phyllotaxis, i, count);
                    let azimuth = turn + random(p.seed, &item.id, "leaf") * 2.0 * PI;
                    let center = centerline(item, fraction);
                    let length = size * (1.0 - 0.35 * fraction);
                    let surface = if p.form == "climber" && p.wall.is_none() { nearest_surface(center, &boxes) } else { None };
                    let points = match (p.form.as_str(), p.wall) {
                        // Climbers on obstacle boxes lay their leaves on the nearest face, just off it, pointing up the
                        // face (or any way on a top), like ivy on a building.
                        ("climber", None) if surface.map_or(false, |(_, _, d)| d < item.radius * 3.0 + 0.05) => {
                            let (_, normal, _) = surface.unwrap();
                            let up = [0.0, 1.0, 0.0];
                            let lifted = subtract(up, scale(normal, dot3(up, normal)));
                            let rise = if hypot(lifted) > 1e-6 { unit(lifted) } else { [azimuth.cos(), 0.0, azimuth.sin()] };
                            let side = unit(cross(normal, rise));
                            let out = unit(add(scale(rise, 0.6 + 0.4 * azimuth.sin().abs()), scale(side, azimuth.cos())));
                            let across = unit(cross(normal, out));
                            let base = add(center, scale(normal, item.radius * 1.5 + 0.004));
                            let middle = add(base, scale(out, length * 0.5));
                            let half = length * p.leaf_width * 0.5;
                            [base, add(middle, scale(across, half)), add(base, scale(out, length)), subtract(middle, scale(across, half))]
                        }
                        // Wall climbers hold their leaves flat against the wall, facing out (like ivy).
                        ("climber", Some(_)) => {
                            let out = [0.0, azimuth.sin().abs() * 0.4 + 0.6, azimuth.cos()];
                            let out = unit(out);
                            let across = unit(cross(out, [1.0, 0.0, 0.0]));
                            let base = add(center, [-item.radius * 1.5, 0.0, 0.0]);
                            let middle = add(base, scale(out, length * 0.5));
                            let half = length * p.leaf_width * 0.5;
                            [base, add(middle, scale(across, half)), add(base, scale(out, length)), subtract(middle, scale(across, half))]
                        }
                        _ => {
                            let base = add(center, [azimuth.cos() * item.radius, 0.0, azimuth.sin() * item.radius]);
                            herb_card(base, azimuth, elevation, length, p.leaf_width, false)
                        }
                    };
                    if shown(&id) && keep(&points) {
                        leaves.push(Leaf::new(p, id, item.id.clone(), points));
                    }
                    i += 1 << p.lod;
                }
            }
        }
    } else {
    let half_width = p.leaf_width * 0.5;
    for item in &g.segments {
        let source = if item.id == "trunk" { "trunk" } else if item.id.contains('/') { "twigs" } else { "branches" };
        let is_tip = item.parent.is_some() && !parents.contains(&item.id);
        if p.graph.leaves != "all" && p.graph.leaves != source && !(p.graph.leaves == "tips" && is_tip) {
            continue;
        }
        let mut length = p.leaf_size.min(hypot(subtract(item.end, item.start)) * 0.65);
        if let Some(profile) = season {
            length *= profile.leaf_scale;
        }
        let mut i = 0u32;
        while i < p.leaves {
            if let Some(profile) = season {
                if profile.coverage < 1.0 && random(p.seed, &format!("{}/leaf-{}", item.id, i), "season") >= profile.coverage {
                    i += 1 << p.lod;
                    continue;
                }
            }
            let (position, turn) = arrangement(&p.phyllotaxis, i, p.leaves);
            let center = centerline(item, position);
            let mut angle = turn + random(p.seed, &item.id, "leaf") * 2.0 * PI;
            let facing = if p.form == "woody" { p.leaf_facing.clamp(0.0, 1.0) } else { 0.0 };
            if facing > 0.0 && center[0].hypot(center[2]) > 1e-9 {
                let difference = center[2].atan2(center[0]) - angle;
                angle += facing * difference.sin().atan2(difference.cos());
            }
            let (x, z) = (angle.cos() * length, angle.sin() * length);
            let mut points = [
                center,
                add(center, [x * 0.5 - z * half_width, length * 0.18, z * 0.5 + x * half_width]),
                add(center, [x, length * 0.34, z]),
                add(center, [x * 0.5 + z * half_width, length * 0.15, z * 0.5 - x * half_width]),
            ];
            if facing > 0.0 {
                let (sin, cos) = (facing * 0.48).sin_cos();
                let axis = [angle.cos(), 0.0, angle.sin()];
                for point in &mut points[1..] {
                    let offset = subtract(*point, center);
                    let forward = offset[0] * axis[0] + offset[2] * axis[2];
                    let rotated = forward * cos + offset[1] * sin;
                    *point = add(*point, scale(axis, rotated - forward));
                    point[1] = center[1] + offset[1] * cos - forward * sin;
                }
            }
            if keep(&points) {
                leaves.push(Leaf::new(p, format!("{}/leaf-{}", item.id, i), item.id.clone(), points));
            }
            i += 1 << p.lod;
        }
    }
    }
    let (flowers, fruit) = g.reproduce(trunk);
    // Roots last: they take no leaves, flowers or light, and leave every other segment unchanged.
    if let Some(index) = trunk {
        if p.form == "woody" && p.roots > 0 {
            g.roots(index, height);
        }
        if p.underground_roots > 0 && p.root_depth > 0.0 {
            g.underground_roots(index);
        }
    }
    Tree { segments: g.segments, leaves, flowers, fruit, bodies }
}
