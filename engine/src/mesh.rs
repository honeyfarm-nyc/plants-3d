//! Tapered tube and leaf-card meshing. A port of `mesh` in src/tree.js; keep the two in step.
use crate::flower::fruit_surface;
use crate::grow::{add, centerline, cross, direction_at, hypot, scale, subtract, unit, Tree};
use crate::project::{Project, Vec3};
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

pub fn mesh(p: &Project, tree: &Tree) -> Mesh {
    let lod = p.lod.min(2) as usize;
    let sides_by_level = [[12usize, 8, 5], [8, 5, 3], [5, 3, 0]][lod];
    let base_rings = [6usize, 4, 2][lod];
    let mut m = Mesh::default();
    for item in tree.segments.iter().filter(|s| lod != 2 || !s.id.contains('/')) {
        let sides = sides_by_level[if item.parent.is_none() { 0 } else if item.id.contains('/') { 2 } else { 1 }];
        let axis = direction_at(item, 0.5);
        let reference = if axis[1].abs() > 0.95 { [1.0, 0.0, 0.0] } else { [0.0, 1.0, 0.0] };
        let first = m.vertices.len() + 1;
        let stride = sides + 1;
        let length = hypot(subtract(item.end, item.start));
        let rings = base_rings * item.nodes.as_ref().map_or(1, |n| n.len() + 1);
        for ring in 0..=rings {
            let fraction = ring as f64 / rings as f64;
            let center = centerline(item, fraction);
            let tangent = direction_at(item, fraction);
            let transverse = cross(reference, tangent);
            let u = unit(if hypot(transverse) > 1e-8 { transverse } else { cross([0.0, 0.0, 1.0], tangent) });
            let v = cross(tangent, u);
            let radius = item.tip + (item.radius - item.tip) * (1.0 - fraction).powf(1.25);
            for side in 0..=sides {
                let angle = 2.0 * PI * (side % sides) as f64 / sides as f64;
                let normal = add(scale(u, angle.cos()), scale(v, angle.sin()));
                m.vertex(add(center, scale(normal, radius)), [side as f64 / sides as f64, fraction * length], normal, p.wall);
                if side < sides && ring < rings {
                    let index = first + ring * stride + side;
                    m.wood.push(vec![index, index + 1, index + stride + 1, index + stride]);
                }
            }
        }
        for end in [0usize, 1] {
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
