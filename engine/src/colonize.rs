//! Space-colonization crowns (Runions et al. 2007): branches grow toward attraction points scattered in a crown
//! envelope until every point is reached. Deterministic for a seed. The resulting node tree is split into
//! branch chains that become segments, with pipe-model radii (thicker where more twigs feed in).
use crate::grow::{add, hypot, random, scale, subtract, unit, Segment};
use crate::project::{Project, Vec3, Volume};
use std::collections::HashMap;
use std::f64::consts::PI;

pub const SHAPES: [&str; 5] = ["ellipsoid", "cone", "dome", "column", "vase"];

/// Whether a point (relative to the crown's centre axis) is inside the envelope: `t` is height through the crown
/// (0 base, 1 top) and `r` the horizontal distance as a fraction of the crown radius.
fn inside(shape: &str, t: f64, r: f64) -> bool {
    if !(0.0..=1.0).contains(&t) {
        return false;
    }
    r <= crown_radius_fraction(shape, t)
}

pub(crate) fn crown_radius_fraction(shape: &str, t: f64) -> f64 {
    match shape {
        "cone" => 1.0 - t,
        "dome" => (1.0 - t * t).sqrt(),
        "column" => 1.0,
        "vase" => 0.35 + 0.65 * t,
        _ => (1.0 - (2.0 * t - 1.0).powi(2)).sqrt(),
    }
}

struct Node {
    position: Vec3,
    parent: Option<usize>,
    children: Vec<usize>,
}

/// Grows the crown from `base` (the top of the trunk) and returns its segments, parented to `trunk_id`.
/// `height` is the plant's grown height; the envelope spans crown_base..1 of it, `spread` widens it.
pub fn crown(p: &Project, base: Vec3, height: f64, trunk_radius: f64, obstacles: &[&Volume], shades: &[&Volume]) -> Vec<Segment> {
    let bottom = height * p.crown_base;
    let span = (height - bottom).max(1e-3);
    let radius = (height * 0.3 * p.spread).max(1e-3);
    let step = (span.max(radius) / 30.0).max(1e-3);
    let influence = step * 9.0;
    let kill = step * 2.0;

    // Attraction points, rejection-sampled in the envelope; obstacles and walls remove them, shade thins them.
    let mut points = Vec::new();
    let target = ((p.attractors as f64) * p.age.max(0.05)).ceil() as usize;
    let mut k = 0u32;
    while points.len() < target && k < p.attractors * 20 {
        let id = format!("attractor-{}", k);
        k += 1;
        let t = random(p.seed, &id, "t");
        let angle = random(p.seed, &id, "a") * 2.0 * PI;
        let r = random(p.seed, &id, "r").sqrt();
        if !inside(&p.crown_shape, t, r) {
            continue;
        }
        let point = [angle.cos() * r * radius, bottom + t * span, angle.sin() * r * radius];
        let blocked = p.wall.is_some_and(|wall| point[0] > wall) || obstacles.iter().any(|v| (0..3).all(|a| point[a] >= v.min[a] && point[a] <= v.max[a]));
        let shaded = shades.iter().filter(|v| (0..3).all(|a| point[a] >= v.min[a] && point[a] <= v.max[a]))
            .any(|v| random(p.seed, &id, "shade") < v.strength.unwrap_or(0.5));
        if !blocked && !shaded {
            points.push(point);
        }
    }

    // Grow from the trunk top: a leader node, then steps toward the attraction points in reach.
    let mut nodes = vec![Node { position: base, parent: None, children: Vec::new() }];
    let tropism = {
        let (azimuth, elevation) = (p.light_azimuth * PI / 180.0, p.light_elevation * PI / 180.0);
        let light = [elevation.cos() * azimuth.cos(), elevation.sin(), elevation.cos() * azimuth.sin()];
        add(scale(light, p.phototropism * 0.4), [0.0, -p.gravity * 0.4, 0.0])
    };
    let cell = influence;
    let key = |q: Vec3| ((q[0] / cell).floor() as i64, (q[1] / cell).floor() as i64, (q[2] / cell).floor() as i64);
    let mut grid: HashMap<(i64, i64, i64), Vec<usize>> = HashMap::new();
    grid.entry(key(base)).or_default().push(0);
    // Bridge from the trunk to the crown when the attraction points start beyond reach.
    while points.iter().all(|q| hypot(subtract(*q, nodes[nodes.len() - 1].position)) > influence) && nodes.len() < 400 {
        let last = nodes.len() - 1;
        let next = add(nodes[last].position, [0.0, step, 0.0]);
        if next[1] > bottom + span {
            break;
        }
        let index = nodes.len();
        nodes[last].children.push(index);
        nodes.push(Node { position: next, parent: Some(last), children: Vec::new() });
        grid.entry(key(next)).or_default().push(index);
    }
    let iterations = 400;
    for _ in 0..iterations {
        if points.is_empty() || nodes.len() > 20000 {
            break;
        }
        let mut pull: HashMap<usize, (Vec3, usize)> = HashMap::new();
        for q in &points {
            let (cx, cy, cz) = key(*q);
            let mut nearest: Option<(usize, f64)> = None;
            for dx in -1..=1 {
                for dy in -1..=1 {
                    for dz in -1..=1 {
                        for &n in grid.get(&(cx + dx, cy + dy, cz + dz)).map(Vec::as_slice).unwrap_or(&[]) {
                            let d = hypot(subtract(*q, nodes[n].position));
                            if d < influence && nearest.is_none_or(|(_, best)| d < best) {
                                nearest = Some((n, d));
                            }
                        }
                    }
                }
            }
            if let Some((n, d)) = nearest {
                let entry = pull.entry(n).or_insert(([0.0; 3], 0));
                entry.0 = add(entry.0, scale(subtract(*q, nodes[n].position), 1.0 / d.max(1e-9)));
                entry.1 += 1;
            }
        }
        if pull.is_empty() {
            break;
        }
        let mut growing: Vec<_> = pull.into_iter().collect();
        growing.sort_by_key(|(n, _)| *n);
        let before = nodes.len();
        for (n, (direction, _)) in growing {
            let direction = add(unit(direction), tropism);
            if hypot(direction) < 1e-9 {
                continue;
            }
            let position = add(nodes[n].position, scale(unit(direction), step));
            // A node that already grew a shoot this way would only duplicate it.
            if position[1] < 0.0 || nodes[n].children.iter().any(|&c| hypot(subtract(nodes[c].position, position)) < step * 0.5) {
                continue;
            }
            let index = nodes.len();
            nodes[n].children.push(index);
            nodes.push(Node { position, parent: Some(n), children: Vec::new() });
            grid.entry(key(position)).or_default().push(index);
        }
        if nodes.len() == before {
            break;
        }
        points.retain(|q| {
            let (cx, cy, cz) = key(*q);
            !(-1..=1).any(|dx| (-1..=1).any(|dy| (-1..=1).any(|dz| grid.get(&(cx + dx, cy + dy, cz + dz))
                .is_some_and(|list| list.iter().any(|&n| hypot(subtract(*q, nodes[n].position)) < kill)))))
        });
    }

    // Pipe model: a node's radius grows with the number of tips it carries.
    let tip_radius = (trunk_radius * 0.04).max(1e-4);
    let mut tips = vec![0usize; nodes.len()];
    for n in (0..nodes.len()).rev() {
        tips[n] = if nodes[n].children.is_empty() { 1 } else { nodes[n].children.iter().map(|&c| tips[c]).sum() };
    }
    let total = tips[0].max(1) as f64;
    let radius_at = |n: usize| (trunk_radius * (tips[n] as f64 / total).powf(1.0 / 2.49)).max(tip_radius);

    // Axes become segments: each follows its leader (the child carrying the most tips) through branch points, and
    // the other children start lateral axes, named <axis>/twig-M. Axes deeper than 12 levels are dropped as fine
    // twigs, so every ID stays editable.
    let mut segments = Vec::new();
    let mut queue: Vec<(usize, String, String)> = nodes[0].children.iter().enumerate()
        .map(|(i, &c)| (c, format!("branch-{}", i + 1), "trunk".to_string())).collect();
    queue.reverse();
    while let Some((first, id, parent)) = queue.pop() {
        let start_node = nodes[first].parent.unwrap_or(0);
        let mut chain = vec![start_node, first];
        let mut laterals = Vec::new();
        let mut at = first;
        while !nodes[at].children.is_empty() {
            let leader = *nodes[at].children.iter().max_by_key(|&&c| (tips[c], std::cmp::Reverse(c))).unwrap();
            laterals.extend(nodes[at].children.iter().copied().filter(|&c| c != leader));
            at = leader;
            chain.push(at);
        }
        let positions: Vec<Vec3> = chain.iter().map(|&n| nodes[n].position).collect();
        let start = positions[0];
        let end = positions[positions.len() - 1];
        // Up to five interior spine nodes, resampled evenly along the axis.
        let interior = (positions.len() - 2).min(5);
        let nodes_out = if interior == 0 { None } else {
            Some((1..=interior).map(|k| {
                let f = k as f64 / (interior + 1) as f64;
                let sample = positions[((positions.len() - 1) as f64 * f).round() as usize];
                subtract(sample, add(start, scale(subtract(end, start), f)))
            }).collect())
        };
        segments.push(Segment { id: id.clone(), parent: Some(parent), start, end, bend: [0.0; 3],
            radius: radius_at(first), tip: radius_at(at).min(radius_at(first)), nodes: nodes_out });
        if id.matches('/').count() >= 12 {
            continue;
        }
        for (i, &c) in laterals.iter().enumerate().rev() {
            queue.push((c, format!("{}/twig-{}", id, i + 1), id.clone()));
        }
    }
    segments
}
