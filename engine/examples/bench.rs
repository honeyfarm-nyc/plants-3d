//! cargo run --release --example bench: times grow + mesh for a large tree.
use plants_engine::{grow::grow, mesh::mesh, project::Project};
use std::time::Instant;

fn main() {
    let p: Project = serde_json::from_value(serde_json::json!({
        "seed": 42, "height": 8, "age": 1, "branches": 200, "spread": 1, "curvature": 0.12, "twigs": 3,
        "leaves": 16, "leafSize": 0.24, "wall": null, "shade": 0, "lod": 0,
        "graph": { "branches": "trunk", "twigs": "branches", "leaves": "tips" }
    })).unwrap();
    let runs = 20;
    let start = Instant::now();
    let mut vertices = 0;
    for _ in 0..runs {
        vertices = mesh(&p, &grow(&p)).vertices.len();
    }
    let compute = start.elapsed().as_secs_f64() * 1000.0 / runs as f64;
    let start = Instant::now();
    let json = serde_json::to_string(&mesh(&p, &grow(&p))).unwrap();
    let encode = start.elapsed().as_secs_f64() * 1000.0;
    println!("{vertices} vertices: grow+mesh {compute:.1} ms, JSON encode {encode:.1} ms ({:.1} MB)", json.len() as f64 / 1e6);
}
