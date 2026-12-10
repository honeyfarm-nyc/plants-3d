use plants_engine::grow::{grow, random, spine_offset};
use plants_engine::mesh::mesh;
use plants_engine::project::{Project, Vec3};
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

#[test]
fn soft_stem_keeps_its_diameter_and_carries_leaves_along_it() {
    let p = project(json!({ "form": "stem", "height": 0.4, "stemDiameter": 0.008, "branches": 4, "twigs": 0,
        "leaves": 6, "leafSize": 0.05, "leafAngle": 20 }));
    let tree = grow(&p);
    let stem = &tree.segments[0];
    assert_eq!(stem.id, "trunk");
    assert!((stem.radius - 0.004).abs() < 1e-12, "stem radius follows stemDiameter");
    assert!(stem.tip > stem.radius * 0.5, "soft stems taper only slightly");
    assert!(tree.segments.iter().filter(|s| s.parent.is_some()).all(|s| s.radius < stem.radius));
    let on_stem = tree.leaves.iter().filter(|leaf| leaf.parent == "trunk").count();
    assert_eq!(on_stem, 6, "leaves grow at nodes along the main stem");
    for leaf in &tree.leaves {
        let length = leaf.points[0].iter().zip(leaf.points[2]).map(|(a, b)| (a - b) * (a - b)).sum::<f64>().sqrt();
        assert!(length <= 0.05 + 1e-9, "{} is no longer than leafSize", leaf.id);
    }
    let geometry = mesh(&p, &tree);
    assert!(geometry.vertices.iter().flatten().all(|v| v.is_finite()));
}

#[test]
fn rosette_leaves_radiate_from_the_crown_and_stay_above_ground() {
    let p = project(json!({ "form": "rosette", "height": 0.02, "stemDiameter": 0.02, "branches": 10, "leaves": 24,
        "leafSize": 0.2, "leafWidth": 0.3, "leafAngle": 10 }));
    let tree = grow(&p);
    assert_eq!(tree.segments.len(), 1, "rosettes ignore branches and twigs");
    assert_eq!(tree.leaves.len(), 24);
    assert!(tree.leaves.iter().all(|leaf| leaf.parent == "trunk" && leaf.points.iter().all(|pt| pt[1] >= 0.0)));
    let reach = |leaf: &plants_engine::grow::Leaf| leaf.points[2][0].hypot(leaf.points[2][2]);
    assert!(reach(&tree.leaves[0]) > reach(&tree.leaves[23]), "outer leaves reach farther than inner ones");
    assert!(reach(&tree.leaves[0]) > 0.15);
    let lod = grow(&project(json!({ "form": "rosette", "leaves": 24, "lod": 1 })));
    assert_eq!(lod.leaves.len(), 12);
}

#[test]
fn leaf_width_scales_the_card_and_keeps_the_default_card() {
    let narrow = grow(&project(json!({ "leafWidth": 0.1 })));
    let classic = grow(&project(json!({})));
    let width = |leaf: &plants_engine::grow::Leaf| {
        let (a, b) = (leaf.points[1], leaf.points[3]);
        ((a[0] - b[0]).powi(2) + (a[2] - b[2]).powi(2)).sqrt()
    };
    assert!(width(&narrow.leaves[0]) < width(&classic.leaves[0]) * 0.3);
    let explicit = grow(&project(json!({ "leafWidth": 0.48 })));
    assert_eq!(explicit.leaves[0].points, classic.leaves[0].points);
}

fn flowering(overrides: Value) -> Project {
    let mut settings = json!({ "form": "stem", "height": 0.5, "stemDiameter": 0.006, "branches": 3, "twigs": 0,
        "leaves": 4, "leafSize": 0.04, "graph": { "branches": "trunk", "twigs": "none", "leaves": "tips" } });
    for (key, value) in overrides.as_object().unwrap() {
        settings[key] = value.clone();
    }
    project(settings)
}

#[test]
fn trees_without_an_inflorescence_have_no_flowers() {
    let p = project(json!({}));
    let tree = grow(&p);
    assert!(tree.flowers.is_empty());
    let geometry = mesh(&p, &tree);
    assert!(geometry.petals.is_empty() && geometry.florets.is_empty());
}

#[test]
fn single_flowers_open_on_every_soft_stem_tip_with_their_petals() {
    let p = flowering(json!({ "inflorescence": "single", "petals": 6, "flowerSize": 0.04, "flowerAngle": 90 }));
    let tree = grow(&p);
    assert_eq!(tree.flowers.len(), 4, "the main stem and three side shoots");
    for flower in &tree.flowers {
        assert_eq!(flower.petals.len(), 6);
        assert!(flower.normal[1] > 0.99, "flowerAngle 90 faces the sky");
        assert!(flower.id.ends_with("/flower"));
        let reach = flower.petals.iter().map(|petal| {
            let tip = petal[2];
            ((tip[0] - flower.center[0]).powi(2) + (tip[2] - flower.center[2]).powi(2)).sqrt()
        }).fold(0.0, f64::max);
        assert!((reach - 0.02).abs() < 0.002, "petals reach the flower radius ({reach})");
    }
    let geometry = mesh(&p, &tree);
    assert_eq!(geometry.petals.len(), 24);
    assert_eq!(geometry.florets.len(), 4, "one centre disc per flower");
    assert!(geometry.vertices.iter().chain(&geometry.normals).flatten().all(|v| v.is_finite()));
}

#[test]
fn composite_heads_pack_disc_florets_inside_the_ray_petals() {
    let p = flowering(json!({ "branches": 0, "inflorescence": "head", "petals": 21, "florets": 120, "flowerSize": 0.2,
        "flowerAngle": 0 }));
    let tree = grow(&p);
    assert_eq!(tree.flowers.len(), 1);
    let head = &tree.flowers[0];
    assert_eq!(head.petals.len(), 21);
    assert_eq!(head.disc.len(), 1 + 120, "disc polygon plus florets");
    assert!(head.normal[1].abs() < 1e-9, "flowerAngle 0 faces sideways");
    let distance = |point: Vec3| ((point[0] - head.center[0]).powi(2) + (point[1] - head.center[1]).powi(2)
        + (point[2] - head.center[2]).powi(2)).sqrt();
    assert!(head.disc[1..].iter().all(|floret| distance(floret[0]) < 0.2 * 0.31), "florets stay on the disc");
    let lod = grow(&flowering(json!({ "branches": 0, "inflorescence": "head", "florets": 120, "lod": 1 })));
    assert_eq!(lod.flowers[0].disc.len(), 1 + 60);
}

#[test]
fn spikes_racemes_and_umbels_carry_florets_on_stable_ids() {
    for (kind, axis_segments) in [("spike", 1), ("raceme", 1 + 8), ("umbel", 8)] {
        let p = flowering(json!({ "branches": 0, "inflorescence": kind, "florets": 8, "floretSpacing": 0.02 }));
        let tree = grow(&p);
        assert_eq!(tree.flowers.len(), 8, "{kind}");
        assert_eq!(tree.segments.len(), 1 + axis_segments, "{kind} axis and stalks");
        let ids: Vec<&str> = tree.flowers.iter().map(|f| f.id.as_str()).collect();
        let again = grow(&p);
        assert_eq!(ids, again.flowers.iter().map(|f| f.id.as_str()).collect::<Vec<_>>(), "{kind} is deterministic");
        assert!(ids.iter().all(|id| id.starts_with("trunk/")), "{kind} ids hang off the shoot");
    }
    let spike = grow(&flowering(json!({ "branches": 0, "inflorescence": "spike", "florets": 10, "floretSpacing": 0.02 })));
    let rachis = spike.segments.iter().find(|s| s.id == "trunk/spike").unwrap();
    let length = rachis.start.iter().zip(rachis.end).map(|(a, b)| (a - b) * (a - b)).sum::<f64>().sqrt();
    assert!((length - 0.2).abs() < 0.01, "spike length is florets x spacing ({length})");
}

#[test]
fn rosettes_raise_a_flower_stalk_and_flowers_rest_out_of_season() {
    let p = project(json!({ "form": "rosette", "height": 0.02, "leaves": 10, "inflorescence": "raceme", "florets": 6,
        "stalkLength": 0.4 }));
    let tree = grow(&p);
    let scape = tree.segments.iter().find(|s| s.id == "scape").unwrap();
    assert!(scape.end[1] > 0.38, "the stalk rises stalkLength above the crown");
    assert_eq!(tree.flowers.len(), 6);
    let young = grow(&project(json!({ "form": "rosette", "inflorescence": "single", "age": 0.4 })));
    assert!(young.flowers.is_empty(), "flowers open from maturity 0.5");
    let mut autumn = project(json!({ "inflorescence": "single", "season": "autumn" }));
    autumn.seasons.insert("autumn".into(), serde_json::from_value(json!({ "coverage": 0.5 })).unwrap());
    assert!(grow(&autumn).flowers.is_empty(), "no flowers in autumn");
}

#[test]
fn named_leaf_shapes_build_blades_inside_the_card_frame() {
    use plants_engine::leaf::{named_profile, SHAPES};
    for shape in SHAPES.iter().skip(1) {
        assert!(named_profile(shape, 0.5) > 0.2, "{shape} has a blade");
        assert!(named_profile(shape, 1.0) < 0.05, "{shape} ends in a tip");
        let p = project(json!({ "branches": 2, "twigs": 1, "leaves": 3, "leafShape": shape, "petiole": 0.2 }));
        let tree = grow(&p);
        let card = grow(&project(json!({ "branches": 2, "twigs": 1, "leaves": 3 })));
        assert_eq!(tree.leaves.len(), card.leaves.len(), "{shape} keeps leaf placement");
        for (leaf, plain) in tree.leaves.iter().zip(&card.leaves) {
            assert_eq!(leaf.points, plain.points, "{shape} keeps the card frame");
            let rows = leaf.blade.as_ref().unwrap();
            assert_eq!(rows.len(), 2 + if *shape == "lobed" { 25 } else { 11 }, "{shape} petiole and blade rows");
            assert_eq!(rows[0][1], leaf.points[0], "{shape} starts at the attachment");
        }
        let geometry = mesh(&p, &tree);
        assert!(geometry.vertices.iter().chain(&geometry.normals).flatten().all(|v| v.is_finite()), "{shape} is finite");
        for leaf in &tree.leaves {
            let (along, edges) = leaf.blade_uv.as_ref().unwrap();
            assert!(along.iter().chain(edges.iter().flatten()).all(|v| (0.0..=1.0).contains(v)), "{shape} UVs stay in the leaf texture");
        }
    }
}

#[test]
fn custom_profiles_droop_fold_and_teeth_reshape_the_blade() {
    let p = project(json!({ "branches": 1, "twigs": 0, "leaves": 1, "leafSize": 0.2, "graph": { "branches": "trunk",
        "twigs": "none", "leaves": "branches" }, "leafProfile": [0, 1, 0], "leafDroop": 1, "leafFold": 1 }));
    let tree = grow(&p);
    let rows = tree.leaves[0].blade.as_ref().unwrap();
    let middle = &rows[rows.len() / 2];
    let width = |row: &[[f64; 3]; 3]| ((row[2][0] - row[0][0]).powi(2) + (row[2][2] - row[0][2]).powi(2)).sqrt();
    assert!(width(middle) > width(&rows[1]), "the custom profile is widest in the middle");
    assert!(middle[0][1] > middle[1][1] && middle[2][1] > middle[1][1], "folded edges rise above the midrib");
    let flat = grow(&project(json!({ "branches": 1, "twigs": 0, "leaves": 1, "leafSize": 0.2, "graph": { "branches": "trunk",
        "twigs": "none", "leaves": "branches" }, "leafProfile": [0, 1, 0] })));
    let tip = |t: &plants_engine::grow::Tree| t.leaves[0].blade.as_ref().unwrap().last().unwrap()[1][1];
    assert!(tip(&tree) < tip(&flat), "droop lowers the tip");
    let toothed = grow(&project(json!({ "leafShape": "elliptic", "serration": 0.8, "lod": 1 })));
    assert_eq!(toothed.leaves[0].blade.as_ref().unwrap().len(), 13, "teeth need finer rows, reduced at LOD 1");
}

#[test]
fn phyllotaxis_places_opposite_pairs_and_whorls_at_shared_nodes() {
    use plants_engine::leaf::arrangement;
    assert_eq!(arrangement("spiral", 3, 9), (4.0 / 10.0, 3.0 * plants_engine::grow::GOLDEN_ANGLE));
    let (a, turn_a) = arrangement("opposite", 4, 8);
    let (b, turn_b) = arrangement("opposite", 5, 8);
    assert_eq!(a, b, "a pair shares its node");
    assert!(((turn_b - turn_a) - std::f64::consts::PI).abs() < 1e-12, "pairs face each other");
    let whorl: Vec<f64> = (0..3).map(|i| arrangement("whorled", i, 9).0).collect();
    assert!(whorl.iter().all(|f| *f == whorl[0]));
    let alternate = (arrangement("alternate", 1, 4).1 - arrangement("alternate", 0, 4).1).abs();
    assert!((alternate - std::f64::consts::PI).abs() < 1e-12);
}

#[test]
fn fruit_hangs_from_tips_and_clusters_spread_down_the_shoot() {
    let p = project(json!({ "branches": 3, "twigs": 0, "graph": { "branches": "trunk", "twigs": "none", "leaves": "tips" },
        "fruit": "round", "fruitSize": 0.08, "fruitCount": 2, "clusters": 3, "inflorescence": "single" }));
    let tree = grow(&p);
    assert_eq!(tree.fruit.len(), 3 * 3 * 2, "three shoots x three clusters x two fruit");
    assert_eq!(tree.flowers.len(), 3 * 3);
    assert!(tree.fruit.iter().any(|f| f.id == "branch-1/fruit-1") && tree.fruit.iter().any(|f| f.id == "branch-1/cluster-3/fruit-2"));
    assert!(tree.fruit.iter().filter(|f| f.kind == "round").all(|f| f.axis[1] < 0.0), "round fruit hangs down");
    let geometry = mesh(&p, &tree);
    assert_eq!(geometry.fruit.len(), tree.fruit.len() * 6 * 8);
    assert!(geometry.vertices.iter().chain(&geometry.normals).flatten().all(|v| v.is_finite()));
    let spring = {
        let mut p = project(json!({ "fruit": "round", "season": "spring" }));
        p.seasons.insert("spring".into(), serde_json::from_value(json!({ "coverage": 0.8 })).unwrap());
        grow(&p)
    };
    assert!(spring.fruit.is_empty(), "no fruit in spring");
    assert!(grow(&project(json!({ "fruit": "cone", "age": 0.55 }))).fruit.is_empty(), "fruit ripens from 0.6");
    let tips = grow(&project(json!({ "branches": 3, "twigs": 0, "graph": { "branches": "trunk", "twigs": "none", "leaves": "tips" },
        "inflorescence": "single" })));
    assert_eq!(tips.flowers.iter().map(|f| f.id.as_str()).collect::<Vec<_>>(),
        ["branch-1/flower", "branch-2/flower", "branch-3/flower"], "one cluster keeps the tip IDs");
}
