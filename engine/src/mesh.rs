//! Tapered tube and leaf-card meshing. A port of `mesh` in src/tree.js; keep the two in step.
use crate::flower::fruit_surface;
use crate::grow::{add, centerline, cross, direction_at, hypot, scale, subtract, unit, Tree};
use crate::grow::Segment;
use crate::project::{Project, Vec3};
use std::collections::HashMap;
use serde::Serialize;
use std::f64::consts::PI;

#[derive(Debug, Clone, Serialize)]
pub struct Part {
    pub id: String,
    pub parent: Option<String>,
    pub first: usize,
    pub count: usize,
    pub pivot: Vec3,
}

/// A capsule between the centres of its two end spheres, following one span of a segment.
#[derive(Debug, Clone, Default, Serialize, PartialEq)]
pub struct Collider {
    pub id: String,
    pub start: Vec3,
    pub end: Vec3,
    pub radius: f64,
}

#[derive(Debug, Clone, Serialize, Default)]
pub struct Mesh {
    pub vertices: Vec<Vec3>,
    pub uv: Vec<[f64; 2]>,
    pub normals: Vec<Vec3>,
    /// 1-based vertex indices, as in OBJ and src/tree.js.
    pub wood: Vec<Vec<usize>>,
    pub foliage: Vec<Vec<usize>>,
    /// Flower petals (flower colour) and flower centres and disc florets (centre colour).
    pub petals: Vec<Vec<usize>>,
    pub florets: Vec<Vec<usize>>,
    /// Fruit surfaces (fruit colour).
    pub fruit: Vec<Vec<usize>>,
    /// Lofted corollas of cup, bell, trumpet and tube flowers (flower colour, untextured and opaque, because the petal
    /// texture's leaf cutout would punch holes in a wrapped surface).
    pub corolla: Vec<Vec<usize>>,
    /// Cactus spines at the areoles (spine colour, untextured).
    #[serde(default)]
    pub spines: Vec<Vec<usize>>,
    /// Collision capsules for the thickest wood (see `colliders`), largest first.
    #[serde(skip_serializing_if = "Vec::is_empty", default)]
    pub colliders: Vec<Collider>,
    /// Moss and lichen on bark (moss colour over the bark texture; see `Project::moss`).
    #[serde(skip_serializing_if = "Vec::is_empty", default)]
    pub moss: Vec<Vec<usize>>,
    pub parts: Vec<Part>,
}

impl Mesh {
    fn vertex(&mut self, mut point: Vec3, texture: [f64; 2], normal: Vec3, wall: Option<f64>) -> usize {
        if let Some(wall) = wall {
            point[0] = point[0].min(wall);
        }
        self.vertices.push(point);
        self.uv.push(texture);
        self.normals.push(normal);
        self.vertices.len()
    }
}

/// Capsules for the thickest wood: each segment at least `collider_min` of the trunk's base radius thick is split into
/// one span per spine node (at most four) so the capsules follow its curve; the `colliders` largest by volume are kept.
pub fn colliders(p: &Project, tree: &Tree) -> Vec<Collider> {
    let Some(trunk) = tree.segments.first() else { return Vec::new() };
    if p.colliders == 0 {
        return Vec::new();
    }
    let threshold = trunk.radius * p.collider_min;
    let mut spans = Vec::new();
    for item in &tree.segments {
        if item.radius < threshold || hypot(subtract(item.end, item.start)) < 1e-6 {
            continue;
        }
        let pieces = item.nodes.as_ref().map_or(1, |nodes| nodes.len() + 1).min(4);
        for k in 0..pieces {
            let (a, b) = (k as f64 / pieces as f64, (k + 1) as f64 / pieces as f64);
            let radius = (radius_at(p, item, a) + radius_at(p, item, b)) * 0.5;
            if radius < threshold * 0.5 {
                continue;
            }
            let id = if pieces == 1 { item.id.clone() } else { format!("{}#{}", item.id, k + 1) };
            spans.push(Collider { id, start: centerline(item, a), end: centerline(item, b), radius });
        }
    }
    let volume = |c: &Collider| hypot(subtract(c.end, c.start)) * c.radius * c.radius;
    spans.sort_by(|a, b| volume(b).total_cmp(&volume(a)));
    spans.truncate(p.colliders as usize);
    spans
}

pub fn mesh(p: &Project, tree: &Tree) -> Mesh {
    let lod = p.lod.min(2) as usize;
    let sides_by_level = [[12usize, 8, 5], [8, 5, 3], [5, 3, 0]][lod];
    let base_rings = [6usize, 4, 2][lod];
    let mut m = Mesh { colliders: colliders(p, tree), ..Mesh::default() };
    let index: HashMap<&str, &Segment> = tree.segments.iter().map(|s| (s.id.as_str(), s)).collect();
    // Bark texture v where each segment starts, so welded children continue their parent's bark.
    let mut v_start: HashMap<&str, f64> = HashMap::new();
    let knots = knot_bumps(p, tree, &index, lod);
    // LOD 2 drops twigs, except on cacti, where the upright half of a saguaro arm is a twig.
    for item in tree.segments.iter().filter(|s| lod != 2 || !s.id.contains('/') || p.form == "cactus") {
        let root = crate::grow::is_root(&item.id);
        let cactus = p.form == "cactus" && !root;
        let pad = cactus && p.cactus_shape == "pads";
        // Ribbed cacti need a few sides per rib so the ridges and grooves show.
        let culm = is_culm(p, item);
        // Close-up bark (LOD 0 trunk and limbs of woody plants and palms): relief carved from the bark texture, and
        // knot and collar bumps; both need more sides and rings.
        let detailed = lod == 0 && !cactus && !culm && ["woody", "palm"].contains(&p.form.as_str()) && !item.id.contains('/');
        let relief = if detailed { p.bark_relief } else { 0.0 };
        let bumps: &[Bump] = knots.get(item.id.as_str()).map_or(&[], |b| b.as_slice());
        let mut sides = if cactus && !pad && p.ribs > 0 {
            (p.ribs as usize * [4, 2, 2][lod]).max(sides_by_level[0])
        } else if cactus {
            [16, 10, 6][lod]
        } else {
            sides_by_level[if item.parent.is_none() { 0 } else if item.id.contains('/') { 2 } else { 1 }]
        };
        // Vertex counts depend only on the project and the segment's place in the tree, never on its current
        // length or children, so every maturity has the same vertices per part (growth animation needs that).
        let knotted = detailed && p.knots > 0.0 && p.form == "woody" && !crate::grow::is_root(&item.id);
        if relief > 0.0 {
            // A few sides per ridge around the tube (fewer on limbs), so the furrows show in the silhouette.
            let ridges = match p.bark_style.as_str() { "plated" => 5.0, "smooth" => 2.0, _ => 9.0 } * p.bark_tile_u.abs().max(0.25);
            let per = if item.parent.is_none() { 4.0 } else { 2.0 };
            sides = sides.max(((ridges * per).ceil() as usize).min(96));
        }
        if knotted {
            sides = sides.max(if item.parent.is_none() { 20 } else { 12 });
        }
        let axis = direction_at(item, 0.5);
        let reference = if axis[1].abs() > 0.95 { [1.0, 0.0, 0.0] } else { [0.0, 1.0, 0.0] };
        let first = m.vertices.len() + 1;
        let stride = sides + 1;
        let length = hypot(subtract(item.end, item.start));
        let flared = item.parent.is_none() && p.root_flare > 0.0 && p.form == "woody";
        // A flared trunk gets extra rings packed toward the ground, where its radius changes fastest.
        // Bamboo culms get rings at every node (and two between), so the node ridges show.
        let mut body = if culm {
            p.internodes.max(2) as usize * [3usize, 2, 1][lod]
        } else {
            base_rings * item.nodes.as_ref().map_or(1, |n| n.len() + 1) * if flared || cactus { 2 } else { 1 }
        };
        if relief > 0.0 {
            // More rings along the tube: plates and lenticel bands need them, long furrows less so.
            let trunk = item.parent.is_none();
            body *= match p.bark_style.as_str() { "plated" => if trunk { 5 } else { 3 }, "smooth" => 2, _ => if trunk { 3 } else { 1 } };
        } else if knotted {
            body *= 2;
        }
        // Domed cactus tips get their own rings, spaced evenly around the dome's curve.
        let dome = if cactus && !pad { (item.radius / length.max(1e-9)).min(0.45) } else { 0.0 };
        let dome_rings = if dome > 0.0 { [6usize, 4, 3][lod] } else { 0 };
        let rings = body + dome_rings;
        let split = body as f64 / rings as f64;
        let spacing = |step: f64| {
            if dome_rings > 0 {
                if step <= split {
                    step / split * (1.0 - dome)
                } else {
                    1.0 - dome + dome * ((step - split) / (1.0 - split) * PI / 2.0).sin()
                }
            } else if flared {
                step * step
            } else {
                step
            }
        };
        let frame = |fraction: f64| {
            let tangent = direction_at(item, fraction);
            let transverse = cross(reference, tangent);
            let u = unit(if hypot(transverse) > 1e-8 { transverse } else { cross([0.0, 0.0, 1.0], tangent) });
            (u, cross(tangent, u))
        };
        let taper = |fraction: f64| radius_at(p, item, fraction);
        // Roots start inside the flared trunk base and grow out through it, so they need no weld.
        let buttressed = p.buttress > 0.0 && root && item.id[5..].parse::<u32>()
            .is_ok_and(|number| number <= crate::grow::MAX_SURFACE_ROOTS);
        // Welding: where the child leaves its parent, each side of the tube starts on the parent's surface.
        let joint = match (p.weld > 0.0 && !root, item.parent.as_deref().and_then(|id| index.get(id))) {
            (true, Some(parent)) if length > 1e-9 => junction(p, parent, item, &taper, &frame, sides, p.weld, length,
                *v_start.get(parent.id.as_str()).unwrap_or(&0.0)),
            _ => None,
        };
        let v0 = joint.as_ref().map_or(0.0, |j| j.v);
        v_start.insert(item.id.as_str(), v0);
        let mut faces = Vec::new();
        for ring in 0..=rings {
            let step = ring as f64 / rings as f64;
            for side in 0..=sides {
                let start = joint.as_ref().map_or(0.0, |j| j.starts[side % sides]);
                let fraction = start + (1.0 - start) * spacing(step);
                let (u, v) = frame(fraction);
                let center = centerline(item, fraction);
                let flare = joint.as_ref().map_or(1.0, |j| j.flare(fraction));
                let radius = taper(fraction) * flare;
                let angle = 2.0 * PI * (side % sides) as f64 / sides as f64;
                let mut radial = add(scale(u, angle.cos()), scale(v, angle.sin()));
                let mut point = add(center, scale(radial, radius));
                if pad {
                    // A pad is a flattened oval: full width along u, thin along v.
                    point = add(center, add(scale(u, angle.cos() * radius), scale(v, angle.sin() * radius * PAD_THICKNESS)));
                    radial = unit(add(scale(u, angle.cos() * PAD_THICKNESS), scale(v, angle.sin())));
                } else if cactus && p.ribs > 0 && p.rib_depth > 0.0 {
                    // Ribs: crests at the full radius, grooves rib_depth deeper; normals tilt across the ribs.
                    let phase = angle * p.ribs as f64;
                    let depth = p.rib_depth * 0.5 * (1.0 - phase.cos());
                    point = add(center, scale(radial, radius * (1.0 - depth)));
                    let along_side = add(scale(u, -angle.sin()), scale(v, angle.cos()));
                    let slope = p.rib_depth * 0.5 * phase.sin() * p.ribs as f64 * 0.35;
                    radial = unit(add(radial, scale(along_side, slope)));
                }
                // Buttress roots are tall planks near the trunk: stretch the section vertically, easing out along it.
                if buttressed {
                    // Only the upper half rises, so the plank stands on the ground and climbs the trunk.
                    let stretch = p.buttress * 4.0 * (1.0 - fraction).powi(2) * if radial[1] > 0.0 { 1.0 } else { 0.0 };
                    point[1] += radial[1] * radius * stretch;
                    radial = unit([radial[0], radial[1] / (1.0 + stretch), radial[2]]);
                }
                let texture = [side as f64 / sides as f64 * p.bark_tile_u + p.bark_offset_u,
                    (v0 + fraction * length) * p.bark_tile_v + p.bark_offset_v];
                if relief > 0.0 {
                    // Carve the texture's height field into the surface: ridges at the full radius, furrows deeper.
                    // The seam side samples side 0, so the tube stays closed.
                    let tu = (side % sides) as f64 / sides as f64 * p.bark_tile_u + p.bark_offset_u;
                    let h = |du: f64, dv: f64| crate::bark::bark_height(tu + du, texture[1] + dv, &p.bark_style);
                    let e = 0.002;
                    let (dh_du, dh_dv) = ((h(e, 0.0) - h(-e, 0.0)) / (2.0 * e), (h(0.0, e) - h(0.0, -e)) / (2.0 * e));
                    point = add(center, scale(radial, radius * (1.0 - relief * (1.0 - h(0.0, 0.0)))));
                    let around = add(scale(u, -angle.sin()), scale(v, angle.cos()));
                    let along = direction_at(item, fraction);
                    let slope_around = dh_du * p.bark_tile_u / (2.0 * PI * radius.max(1e-6));
                    let slope_along = dh_dv * p.bark_tile_v;
                    radial = unit(subtract(radial, scale(add(scale(around, slope_around), scale(along, slope_along)), relief * radius)));
                }
                if !bumps.is_empty() {
                    // Knots and collars: smooth bumps pushing the surface out, with normals tilted down their slopes.
                    let surface = add(center, scale(unit(subtract(point, center)), radius));
                    let (mut bulge, mut gradient) = (0.0, [0.0; 3]);
                    for bump in bumps {
                        let offset = subtract(surface, bump.at);
                        let g = bump.height * (-dot3(offset, offset) / (bump.width * bump.width)).exp();
                        bulge += g;
                        gradient = add(gradient, scale(offset, -2.0 * g / (bump.width * bump.width)));
                    }
                    let out = unit(subtract(point, center));
                    point = add(point, scale(out, bulge));
                    let tangential = subtract(gradient, scale(out, dot3(gradient, out)));
                    radial = unit(subtract(radial, tangential));
                }
                // The seam ring blends toward the parent's surface normal so lighting runs smoothly across the joint.
                let normal = match (&joint, ring) {
                    (Some(j), 0) => j.blend(point, radial),
                    _ => radial,
                };
                m.vertex(point, texture, normal, p.wall);
                if side < sides && ring < rings {
                    let index = first + ring * stride + side;
                    faces.push(vec![index, index + 1, index + stride + 1, index + stride]);
                }
            }
        }
        // Moss settles on low, north-facing (-Z) and upward-facing bark, in patches.
        for face in faces {
            if p.moss > 0.0 && !cactus && !culm && moss_at(p, &m, &face) {
                m.moss.push(face);
            } else {
                m.wood.push(face);
            }
        }
        for end in [0usize, 1] {
            if end == 0 && joint.is_some() {
                continue; // a welded base sits on the parent's surface and needs no cap
            }
            let normal = scale(direction_at(item, end as f64), if end == 1 { 1.0 } else { -1.0 });
            let mut cap: Vec<usize> = (0..sides).map(|i| {
                let angle = 2.0 * PI * i as f64 / sides as f64;
                let point = m.vertices[first + end * rings * stride + i - 1];
                m.vertex(point, [0.5 + 0.5 * angle.cos(), 0.5 + 0.5 * angle.sin()], normal, p.wall)
            }).collect();
            if end == 0 {
                cap.reverse();
            }
            m.wood.push(cap);
        }
        if cactus && p.spine_length > 0.0 {
            spines(&mut m, p, item, &frame, &taper, lod);
        }
        m.parts.push(Part { id: item.id.clone(), parent: item.parent.clone(), first: first - 1,
            count: m.vertices.len() - first + 1, pivot: item.start });
    }
    const TEXTURES: [[f64; 2]; 4] = [[0.5, 0.0], [0.0, 0.5], [0.5, 1.0], [1.0, 0.5]];
    for leaf in &tree.leaves {
        let first = m.vertices.len();
        let pts = leaf.points;
        if let (Some(rows), Some((along, edges))) = (&leaf.blade, &leaf.blade_uv) {
            // Shaped blade: three vertices per row (left, midrib, right), two quads between rows.
            let mut row_normals = Vec::with_capacity(rows.len());
            for (r, row) in rows.iter().enumerate() {
                let next = rows[(r + 1).min(rows.len() - 1)][1];
                let previous = rows[r.saturating_sub(1)][1];
                let forward = subtract(next, previous);
                let across = subtract(row[2], row[0]);
                let mut normal = cross(across, forward);
                if hypot(normal) < 1e-12 {
                    normal = cross(subtract(pts[1], pts[0]), subtract(pts[2], pts[0]));
                }
                let normal = unit(normal);
                row_normals.push(normal);
                let us = [edges[r][0], 0.5, edges[r][1]];
                for (k, point) in row.iter().enumerate() {
                    m.vertex(*point, [us[k], along[r]], normal, p.wall);
                }
                if r + 1 < rows.len() {
                    let a = first + 1 + r * 3;
                    m.foliage.push(vec![a, a + 3, a + 4, a + 1]);
                    m.foliage.push(vec![a + 1, a + 4, a + 5, a + 2]);
                }
            }
            if let Some(under) = &leaf.blade_under {
                // Thick leaves: an underside midrib joined to both edges, closing a lens-shaped cross-section.
                let bottom = first + 1 + rows.len() * 3;
                for (r, point) in under.iter().enumerate() {
                    m.vertex(*point, [0.5, along[r]], scale(row_normals[r], -1.0), p.wall);
                }
                for r in 0..rows.len() - 1 {
                    let (left, right, below) = (first + 1 + r * 3, first + 3 + r * 3, bottom + r);
                    m.foliage.push(vec![left, below, below + 1, left + 3]);
                    m.foliage.push(vec![below, right, right + 3, below + 1]);
                }
            }
        } else {
            let normal = unit(cross(subtract(pts[1], pts[0]), subtract(pts[2], pts[0])));
            let face: Vec<usize> = (0..4).map(|i| m.vertex(pts[i], TEXTURES[i], normal, p.wall)).collect();
            m.foliage.push(face);
        }
        m.parts.push(Part { id: leaf.id.clone(), parent: Some(leaf.parent.clone()), first, count: m.vertices.len() - first,
            pivot: pts[0] });
    }
    for flower in &tree.flowers {
        let first = m.vertices.len();
        for pts in &flower.petals {
            let normal = unit(cross(subtract(pts[1], pts[0]), subtract(pts[2], pts[0])));
            let face: Vec<usize> = (0..4).map(|i| m.vertex(pts[i], TEXTURES[i], normal, p.wall)).collect();
            m.petals.push(face);
        }
        if let Some(corolla) = &flower.corolla {
            let base = m.vertices.len() + 1;
            let rings = corolla.rings.len() - 1;
            let stride = corolla.rings[0].len();
            for (r, ring) in corolla.rings.iter().enumerate() {
                for (s, (point, normal)) in ring.iter().enumerate() {
                    m.vertex(*point, [s as f64 / (stride - 1) as f64, r as f64 / rings as f64], *normal, p.wall);
                }
            }
            // Wind the quads so their faces point the same way as the outward normals (renderers cull by winding).
            let mid = &corolla.rings[rings / 2];
            let along = subtract(corolla.rings[rings / 2 + 1][0].0, mid[0].0);
            let face = cross(subtract(mid[1].0, mid[0].0), along);
            let outward = face[0] * mid[0].1[0] + face[1] * mid[0].1[1] + face[2] * mid[0].1[2] >= 0.0;
            // Close the base with a cap facing back along the stalk.
            let back = scale(flower.normal, -1.0);
            let ring = &corolla.rings[0][..stride - 1];
            let cap: Vec<usize> = ring.iter().map(|(point, _)| m.vertex(*point, [0.5, 0.0], back, p.wall)).collect();
            let turn = cross(subtract(ring[1].0, ring[0].0), subtract(ring[2].0, ring[1].0));
            let facing_back = turn[0] * back[0] + turn[1] * back[1] + turn[2] * back[2] >= 0.0;
            m.corolla.push(if facing_back { cap } else { cap.into_iter().rev().collect() });
            for r in 0..rings {
                for s in 0..stride - 1 {
                    let a = base + r * stride + s;
                    m.corolla.push(if outward { vec![a, a + 1, a + stride + 1, a + stride] }
                        else { vec![a, a + stride, a + stride + 1, a + 1] });
                }
            }
        }
        for polygon in &flower.disc {
            let sides = polygon.len();
            let face: Vec<usize> = polygon.iter().enumerate().map(|(i, point)| {
                let angle = 2.0 * PI * i as f64 / sides as f64;
                m.vertex(*point, [0.5 + 0.5 * angle.cos(), 0.5 + 0.5 * angle.sin()], flower.normal, p.wall)
            }).collect();
            m.florets.push(face);
        }
        m.parts.push(Part { id: flower.id.clone(), parent: Some(flower.parent.clone()), first,
            count: m.vertices.len() - first, pivot: flower.center });
    }
    let (rings, sides) = [(6usize, 8usize), (4, 6), (3, 5)][lod];
    // Bodies (bulbs) use the bark material; fruit has its own.
    for (item, wood) in tree.bodies.iter().map(|b| (b, true)).chain(tree.fruit.iter().map(|f| (f, false))) {
        let first = m.vertices.len();
        let surface = fruit_surface(item, rings, sides);
        for (ring, points) in surface.iter().enumerate() {
            for (side, (point, normal)) in points.iter().enumerate() {
                m.vertex(*point, [side as f64 / sides as f64, ring as f64 / rings as f64], *normal, p.wall);
            }
        }
        for ring in 0..rings {
            for side in 0..sides {
                let a = first + 1 + ring * sides + side;
                let b = first + 1 + ring * sides + (side + 1) % sides;
                let face = vec![a, a + sides, b + sides, b];
                if wood { m.wood.push(face) } else { m.fruit.push(face) }
            }
        }
        m.parts.push(Part { id: item.id.clone(), parent: Some(item.parent.clone()), first, count: m.vertices.len() - first,
            pivot: item.center });
    }
    m
}

/// Where a child branch meets its parent: per-side start fractions on the parent's surface, the collar, and the
/// parent surface for normal blending.
struct Joint {
    starts: Vec<f64>,
    collar: f64,
    reach: f64,
    center: Vec3,
    axis: Vec3,
    v: f64,
}

impl Joint {
    /// Collar: the child's radius widens by `collar` toward the joint, easing out over `reach` of its length.
    fn flare(&self, fraction: f64) -> f64 {
        if fraction >= self.reach { 1.0 } else { 1.0 + self.collar * (1.0 - fraction / self.reach).powi(2) }
    }

    fn blend(&self, point: Vec3, radial: Vec3) -> Vec3 {
        let offset = subtract(point, self.center);
        let along: f64 = offset.iter().zip(self.axis).map(|(a, b)| a * b).sum();
        let outward = subtract(offset, scale(self.axis, along));
        if hypot(outward) < 1e-12 {
            return radial;
        }
        unit(add(scale(radial, 0.5), scale(unit(outward), 0.5)))
    }
}

const PAD_THICKNESS: f64 = 0.18;

/// A bamboo culm: a stem from the clump (not a side branch).
fn is_culm(p: &Project, item: &Segment) -> bool {
    p.form == "bamboo" && item.parent.as_deref() == Some("trunk")
}

/// Areoles along the rib crests (or in a grid on both faces of a pad), each with three spines radiating out.
fn spines(m: &mut Mesh, p: &Project, item: &Segment, frame: &dyn Fn(f64) -> (Vec3, Vec3), taper: &dyn Fn(f64) -> f64, lod: usize) {
    let length = hypot(subtract(item.end, item.start));
    let spacing = (p.spine_length * 1.6).max(0.01) * (1 << lod) as f64;
    let rows = ((length / spacing) as usize).clamp(2, 120);
    let pad = p.cactus_shape == "pads";
    let columns: Vec<f64> = if pad {
        // Across the pad face, on both sides.
        let across = ((item.radius * 1.6 / spacing) as usize).clamp(2, 20);
        (0..across).flat_map(|k| { let x = (k as f64 + 0.5) / across as f64 * 2.0 - 1.0; [x, -x - 3.0] }).collect()
    } else {
        (0..p.ribs.max(6)).map(|k| k as f64).collect()
    };
    let width = p.spine_length * 0.05;
    for row in 0..rows {
        let fraction = (row as f64 + if row % 2 == 0 { 0.5 } else { 0.75 }) / rows as f64;
        if fraction > 0.985 {
            continue;
        }
        let (u, v) = frame(fraction);
        let center = centerline(item, fraction);
        let tangent = direction_at(item, fraction);
        let radius = taper(fraction);
        if radius < item.radius * 0.15 {
            continue;
        }
        for &column in &columns {
            let (point, out) = if pad {
                // column in [-1, 1] is the front face, below -2 the back face (mirrored).
                let (x, side) = if column < -2.0 { (-(column + 3.0), -1.0) } else { (column, 1.0) };
                let edge = (1.0 - x * x).max(0.0).sqrt();
                (add(center, add(scale(u, x * radius * 0.85), scale(v, side * radius * PAD_THICKNESS * edge))), scale(v, side))
            } else {
                let angle = 2.0 * PI * column / p.ribs.max(6) as f64;
                let radial = add(scale(u, angle.cos()), scale(v, angle.sin()));
                (add(center, scale(radial, radius)), radial)
            };
            let side = unit(cross(out, tangent));
            for (k, (lean, spread)) in [(0.15, 0.0), (-0.35, 0.5), (-0.35, -0.5)].iter().enumerate() {
                let reach = p.spine_length * if k == 0 { 1.0 } else { 0.7 };
                let direction = unit(add(add(out, scale(tangent, *lean)), scale(side, *spread)));
                let tip = add(point, scale(direction, reach));
                let across = unit(cross(direction, out));
                let across = if hypot(across) > 0.5 { across } else { side };
                let a = m.vertex(add(point, scale(across, width)), [0.0, 0.0], out, p.wall);
                let b = m.vertex(tip, [0.5, 1.0], out, p.wall);
                let c = m.vertex(subtract(point, scale(across, width)), [1.0, 0.0], out, p.wall);
                m.spines.push(vec![a, b, c]);
            }
        }
    }
}

/// Tube radius at `fraction` along a segment: the usual taper, widened near the ground on a flared woody trunk.
/// Cactus stems keep their width and end in a dome; barrels bulge; pads are pointed ovals.
fn dot3(a: Vec3, b: Vec3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

/// A smooth bump on a tube's surface: a branch collar or a pruned knot.
struct Bump {
    at: Vec3,
    width: f64,
    height: f64,
}

/// Parent fraction nearest a point (the child's base).
fn attach_fraction(parent: &Segment, point: Vec3) -> f64 {
    let distance = |f: f64| hypot(subtract(centerline(parent, f), point));
    let mut best = (0..=32).map(|k| k as f64 / 32.0).fold((0.0, f64::INFINITY), |b, f| {
        let d = distance(f);
        if d < b.1 { (f, d) } else { b }
    }).0;
    let mut step = 1.0 / 64.0;
    for _ in 0..12 {
        for candidate in [best - step, best + step] {
            if (0.0..=1.0).contains(&candidate) && distance(candidate) < distance(best) {
                best = candidate;
            }
        }
        step *= 0.5;
    }
    best
}

/// Knots (`Project::knots`) at LOD 0 on woody trunks and limbs: a collar where each branch leaves, and a few pruned
/// knots placed from a hash of the segment ID. Keyed by the segment carrying them.
fn knot_bumps<'a>(p: &Project, tree: &'a Tree, index: &HashMap<&str, &'a Segment>, lod: usize) -> HashMap<&'a str, Vec<Bump>> {
    let mut bumps: HashMap<&str, Vec<Bump>> = HashMap::new();
    if lod != 0 || p.knots <= 0.0 || p.form != "woody" {
        return bumps;
    }
    let carries = |s: &Segment| !s.id.contains('/');
    for child in &tree.segments {
        let Some(parent) = child.parent.as_deref().and_then(|id| index.get(id)) else { continue };
        if !carries(parent) || crate::grow::is_root(&child.id) {
            continue;
        }
        let f = attach_fraction(parent, child.start);
        if f > 0.95 {
            continue; // a leader continuing from the tip
        }
        let axis = direction_at(parent, f);
        let direction = direction_at(child, 0.0);
        let side = subtract(direction, scale(axis, dot3(direction, axis)));
        if hypot(side) < 1e-6 {
            continue;
        }
        let parent_radius = radius_at(p, parent, f);
        let at = add(centerline(parent, f), scale(unit(side), parent_radius));
        let height = (p.knots * 0.5 * child.radius).min(0.35 * parent_radius);
        bumps.entry(parent.id.as_str()).or_default().push(Bump { at, width: 1.4 * child.radius.max(1e-4), height });
    }
    for item in tree.segments.iter().filter(|s| carries(s) && !crate::grow::is_root(&s.id)) {
        let count = (p.knots * if item.parent.is_none() { 5.0 } else { 2.0 }).round() as usize;
        let mut state = item.id.bytes().fold(0x811c9dc5u32, |h, b| (h ^ b as u32).wrapping_mul(0x01000193));
        let mut next = || {
            state = state.wrapping_mul(1664525).wrapping_add(1013904223);
            (state >> 8) as f64 / 16777216.0
        };
        let tangent = direction_at(item, 0.5);
        let reference = if tangent[1].abs() > 0.95 { [1.0, 0.0, 0.0] } else { [0.0, 1.0, 0.0] };
        let u = unit(cross(reference, tangent));
        let v = cross(tangent, u);
        for _ in 0..count {
            let f = 0.15 + 0.75 * next();
            let angle = 2.0 * PI * next();
            let radius = radius_at(p, item, f);
            let at = add(centerline(item, f), scale(add(scale(u, angle.cos()), scale(v, angle.sin())), radius));
            bumps.entry(item.id.as_str()).or_default().push(Bump { at, width: 0.55 * radius, height: p.knots * 0.2 * radius });
        }
    }
    bumps
}

/// Whether a bark face gets moss: low, north-facing (-Z) and upward-facing faces score highest, broken into patches.
fn moss_at(p: &Project, m: &Mesh, face: &[usize]) -> bool {
    let n = face.len() as f64;
    let (mut center, mut normal) = ([0.0; 3], [0.0; 3]);
    for &i in face {
        center = add(center, scale(m.vertices[i - 1], 1.0 / n));
        normal = add(normal, m.normals[i - 1]);
    }
    let normal = unit(normal);
    let reach = p.height.max(0.1) * (0.15 + 0.6 * p.moss);
    let low = (1.0 - center[1].max(0.0) / reach).clamp(0.0, 1.0);
    let score = 0.55 * -normal[2] + 0.25 * normal[1].max(0.0) + 0.6 * low + 0.35 * (crate::bark::patch(center) - 0.5);
    score > 1.05 - 0.75 * p.moss
}

pub fn radius_at(p: &Project, item: &Segment, fraction: f64) -> f64 {
    let radius = item.tip + (item.radius - item.tip) * (1.0 - fraction).powf(1.25);
    if is_culm(p, item) {
        // A raised ring at each node.
        let rings_between = [3.0, 2.0, 1.0][p.lod.min(2) as usize];
        let t = fraction * p.internodes.max(2) as f64;
        let distance = (t - t.round()).abs();
        return radius * (1.0 + 0.07 * (1.0 - distance * rings_between * 1.5).max(0.0));
    }
    if p.form == "cactus" {
        let length = hypot(subtract(item.end, item.start)).max(1e-9);
        return match p.cactus_shape.as_str() {
            "pads" => radius * (PI * (0.03 + 0.94 * fraction)).sin().powf(0.45),
            "globular" if item.parent.is_none() => radius * (PI * (0.08 + 0.92 * fraction)).sin().powf(0.45),
            _ => {
                // A hemispherical dome of the stem's own radius at the top, and a slight narrowing at the base.
                let dome = (radius / length).min(0.45);
                let top = if fraction > 1.0 - dome { (1.0 - ((fraction - 1.0 + dome) / dome).powi(2)).max(0.0).sqrt().max(0.05) } else { 1.0 };
                let base = if item.parent.is_some() { 1.0 } else { 0.85 + 0.15 * (fraction / 0.05).min(1.0) };
                radius * top * base
            }
        };
    }
    if item.parent.is_some() || p.root_flare <= 0.0 || p.form != "woody" {
        return radius;
    }
    let length = hypot(subtract(item.end, item.start));
    let rise = fraction * length / (item.radius * 2.5).max(1e-9);
    radius * (1.0 + p.root_flare * 1.4 * (-rise).exp())
}

fn dot(a: Vec3, b: Vec3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

#[allow(clippy::too_many_arguments)]
fn junction(p: &Project, parent: &Segment, child: &Segment, taper: &dyn Fn(f64) -> f64, frame: &dyn Fn(f64) -> (Vec3, Vec3), sides: usize,
    weld: f64, length: f64, parent_v: f64) -> Option<Joint> {
    // Attachment: the parent's centreline point nearest the child's base.
    let best = attach_fraction(parent, child.start);
    // A shoot continuing from its parent's tip (a leader) leaves through the end, not the side: no weld there.
    if best > 0.95 {
        return None;
    }
    let center = centerline(parent, best);
    let axis = direction_at(parent, best);
    let parent_radius = radius_at(p, parent, best);
    let parent_length = hypot(subtract(parent.end, parent.start));
    // The collar widens the child by up to 80% of its radius, but never beyond 95% of the parent's radius, so the
    // joint ring always fits on the parent's surface (a child as thick as its parent narrows slightly instead).
    let collar = (weld * 0.8).min(0.95 * parent_radius / taper(0.0).max(1e-9) - 1.0);
    let reach = (2.5 * parent_radius / length).clamp(0.02, 0.5);
    let mut joint = Joint { starts: Vec::new(), collar, reach, center, axis, v: parent_v + best * parent_length };
    let direction = direction_at(child, 0.0);
    let (u, v) = frame(0.0);
    let base_radius = taper(0.0) * joint.flare(0.0);
    joint.starts = (0..sides).map(|side| {
        let angle = 2.0 * PI * side as f64 / sides as f64;
        let point = add(child.start, scale(add(scale(u, angle.cos()), scale(v, angle.sin())), base_radius));
        // March along the child until this side's surface point leaves the parent's cylinder.
        let offset = subtract(point, center);
        let q = subtract(offset, scale(axis, dot(offset, axis)));
        let d = subtract(direction, scale(axis, dot(direction, axis)));
        let (a, b, c) = (dot(d, d), 2.0 * dot(q, d), dot(q, q) - parent_radius * parent_radius);
        let discriminant = b * b - 4.0 * a * c;
        let t = if a < 1e-9 || discriminant < 0.0 || c >= 0.0 { 0.0 } else { (-b + discriminant.sqrt()) / (2.0 * a) };
        // Never past the parent's own end: the seam stays where the parent's surface actually is.
        let room = (1.0 - best) * parent_length / dot(direction, axis).abs().max(1e-9);
        (t.min(room) / length).clamp(0.0, 0.5)
    }).collect();
    Some(joint)
}
