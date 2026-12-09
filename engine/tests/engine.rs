use plants_engine::grow::{grow, random, spine_offset};
use plants_engine::mesh::mesh;
use plants_engine::project::Project;
use plants_engine::worker::respond;
use serde_json::{json, Value};

fn project(overrides: Value) -> Project {
    let mut base = json!({
        "seed": 42, "height": 8, "age": 1, "branches": 22, "spread": 1, "curvature": 0.12, "twigs": 3,
        "twigDepth": 1, "spineNodes": 1, "gnarl": 0, "leaves": 9, "leafSize": 0.24, "wall": null, "shade": 0,
        "lod": 0, "volumes": [], "graph": { "branches": "trunk", "twigs": "branches", "leaves": "tips" },
        "pruned": [], "pinned": {}, "bends": {}, "spines": {}
    });
    for (const_key, value) in overrides.as_object().unwrap() {
        base[const_key] = value.clone();
    }
    serde_json::from_value(base).unwrap()
}

#[test]
fn gravity_keeps_pinned_twig_geometry_finite() {
    let id = "branch-1/twig-1/twig-1";
    let p = project(json!({
        "branches": 1, "twigs": 1, "twigDepth": 2, "curvature": 0,
        "gravity": 5.0 / 6.0, "pinned": { (id): [0, -1, 0] }
    }));
    let tree = grow(&p);
    let twig = tree.segments.iter().find(|segment| segment.id == id).unwrap();
    assert_eq!(twig.bend, [0.0; 3]);
    let geometry = mesh(&p, &tree);
    assert!(geometry.vertices.iter().chain(&geometry.normals).flatten().all(|v| v.is_finite()));
}

#[test]
fn seeded_hash_matches_javascript() {
    assert_eq!(random(42, "trunk", "bend"), 0.10033097048290074);
    assert_eq!(random(-2147483648, "branch-1", "angle"), 0.31970464205369353);
    assert_eq!(random(2147483647, "branch-12/twig-3", "leaf"), 0.5593422057572752);
}

#[test]
fn hierarchy_counts_and_ids() {
    let tree = grow(&project(json!({ "branches": 3, "twigs": 2, "twigDepth": 3 })));
    assert_eq!(tree.segments.len(), 1 + 3 * (1 + 2 + 4 + 8));
    assert!(tree.segments.iter().any(|s| s.id == "branch-1/twig-2/twig-1/twig-2"));
    let pruned = grow(&project(json!({ "branches": 3, "twigs": 2, "twigDepth": 3, "pruned": ["branch-1/twig-2"] })));
    assert!(!pruned.segments.iter().any(|s| s.id.starts_with("branch-1/twig-2")));
}

#[test]
fn spine_passes_through_nodes() {
    let nodes = [[0.3, 0.0, 0.0], [0.0, 0.2, -0.1]];
    let (at_first, _) = spine_offset(&nodes, 1.0 / 3.0);
    assert!((at_first[0] - 0.3).abs() < 1e-12);
    let (at_end, _) = spine_offset(&nodes, 1.0);
    assert!(at_end.iter().all(|v| v.abs() < 1e-12));
}

#[test]
fn mesh_indices_are_valid_and_normals_unit() {
    let p = project(json!({ "branches": 6, "spineNodes": 3, "gnarl": 0.2 }));
    let m = mesh(&p, &grow(&p));
    let count = m.vertices.len();
    assert!(m.wood.iter().chain(&m.foliage).flatten().all(|&i| i >= 1 && i <= count));
    assert!(m.normals.iter().all(|n| ((n[0] * n[0] + n[1] * n[1] + n[2] * n[2]).sqrt() - 1.0).abs() < 1e-9));
}

#[test]
fn worker_reports_errors_with_the_request_id() {
    let bad: Value = serde_json::from_str(&respond(r#"{"id":7,"project":{},"ages":[1]}"#)).unwrap();
    assert_eq!(bad["id"], 7);
    assert!(bad["error"].as_str().unwrap().starts_with("Invalid request"));
    let request = json!({ "id": 8, "project": serde_json::to_value(json!({
        "seed": 1, "height": 5, "age": 1, "branches": 2, "spread": 1, "curvature": 0.1, "twigs": 0, "leaves": 0,
        "leafSize": 0.2, "wall": null, "shade": 0, "lod": 0, "graph": { "branches": "trunk", "twigs": "branches", "leaves": "tips" }
    })).unwrap(), "ages": [1], "summary": true });
    let ok: Value = serde_json::from_str(&respond(&request.to_string())).unwrap();
    assert_eq!(ok["result"]["frames"][0]["segments"], 3);
    assert_eq!(ok["result"]["backend"], "rust");
}
