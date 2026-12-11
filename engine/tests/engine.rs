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
    // Like project() in src/project.js, the default Leaves source follows the growth form.
    if overrides.get("graph").and_then(|g| g.get("leaves")).is_none() {
        let form = base.get("form").and_then(Value::as_str).unwrap_or("woody");
        base["graph"]["leaves"] = json!(match form {
            "stem" | "climber" => "all",
            "rosette" | "succulent" | "bulb" | "grass" => "trunk",
            "fern" => "branches",
            _ => "tips",
        });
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

fn finite(p: &Project, tree: &plants_engine::grow::Tree) -> plants_engine::mesh::Mesh {
    let geometry = mesh(p, tree);
    assert!(geometry.vertices.iter().chain(&geometry.normals).flatten().all(|v| v.is_finite()), "{} geometry is finite", p.form);
    let count = geometry.vertices.len();
    for faces in [&geometry.wood, &geometry.foliage, &geometry.petals, &geometry.florets, &geometry.fruit] {
        assert!(faces.iter().flatten().all(|&i| i >= 1 && i <= count), "{} faces index real vertices", p.form);
    }
    geometry
}

#[test]
fn grass_clumps_raise_blades_and_seed_stalks_within_the_clump() {
    let p = project(json!({ "form": "grass", "height": 0.01, "stemDiameter": 0.01, "clump": 0.3, "leaves": 40, "leafSize": 0.5,
        "leafWidth": 0.04, "leafAngle": 70, "leafDroop": 0.5, "inflorescence": "spike", "stalks": 5, "stalkLength": 0.8 }));
    let tree = grow(&p);
    assert_eq!(tree.leaves.len(), 40);
    assert!(tree.leaves.iter().all(|leaf| leaf.blade.is_some()), "grass blades default to strap leaves");
    assert!(tree.leaves.iter().all(|leaf| leaf.points[0][0].hypot(leaf.points[0][2]) <= 0.15 + 1e-9), "blades start inside the clump");
    assert!(tree.leaves.iter().all(|leaf| leaf.blade.as_ref().unwrap().iter().flatten().all(|pt| pt[1] >= 0.0)));
    let stalks: Vec<_> = tree.segments.iter().filter(|s| s.id.starts_with("scape") && !s.id.contains('/')).collect();
    assert_eq!(stalks.len(), 5);
    assert!(stalks.iter().all(|s| s.end[1] > 0.6));
    finite(&p, &tree);
}

#[test]
fn ferns_arch_fronds_with_paired_tapering_leaflets_and_never_flower() {
    let p = project(json!({ "form": "fern", "height": 0.8, "stemDiameter": 0.02, "branches": 10, "leaves": 12, "leafSize": 0.1,
        "leafAngle": 40, "gravity": 0.4, "inflorescence": "single", "fruit": "round" }));
    let tree = grow(&p);
    let fronds: Vec<_> = tree.segments.iter().filter(|s| s.parent.as_deref() == Some("trunk")).collect();
    assert_eq!(fronds.len(), 10);
    assert!(fronds.iter().all(|f| (0.4..=0.85).contains(&((f.end[0] - f.start[0]).hypot(f.end[1] - f.start[1]).hypot(f.end[2] - f.start[2])))));
    assert_eq!(tree.leaves.len(), 10 * 12 * 2);
    assert!(tree.flowers.is_empty() && tree.fruit.is_empty(), "ferns do not flower or fruit");
    let pinna = |k: usize| tree.leaves.iter().find(|l| l.id == format!("branch-1/leaf-{k}")).unwrap();
    let length = |l: &plants_engine::grow::Leaf| {
        let (a, b) = (l.points[0], l.points[2]);
        ((a[0] - b[0]).powi(2) + (a[1] - b[1]).powi(2) + (a[2] - b[2]).powi(2)).sqrt()
    };
    assert!(length(pinna(22)) < length(pinna(6)), "leaflets taper toward the frond tip");
    finite(&p, &tree);
}

#[test]
fn succulents_have_thick_leaves_with_a_closed_underside() {
    let p = project(json!({ "form": "succulent", "height": 0.03, "stemDiameter": 0.025, "leaves": 24, "leafSize": 0.06,
        "leafWidth": 0.5, "leafThickness": 0.4, "leafFold": -0.3 }));
    let tree = grow(&p);
    assert_eq!(tree.leaves.len(), 24);
    let leaf = &tree.leaves[0];
    let rows = leaf.blade.as_ref().unwrap();
    let under = leaf.blade_under.as_ref().unwrap();
    assert_eq!(under.len(), rows.len());
    let middle = rows.len() / 2;
    assert!(under[middle][1] < rows[middle][1][1], "the underside bulges below the midrib");
    let geometry = finite(&p, &tree);
    let thin = mesh(&project(json!({ "form": "succulent", "height": 0.03, "stemDiameter": 0.025, "leaves": 24, "leafSize": 0.06,
        "leafWidth": 0.5 })), &grow(&project(json!({ "form": "succulent", "height": 0.03, "stemDiameter": 0.025, "leaves": 24,
        "leafSize": 0.06, "leafWidth": 0.5 }))));
    assert_eq!(geometry.foliage.len(), thin.foliage.len() * 2, "thick leaves add an underside");
}

#[test]
fn bulbs_sit_below_ground_with_leaves_and_a_flower_stalk_above() {
    let p = project(json!({ "form": "bulb", "height": 0.04, "stemDiameter": 0.04, "leaves": 5, "leafSize": 0.25,
        "inflorescence": "single", "stalkLength": 0.35 }));
    let tree = grow(&p);
    assert_eq!(tree.bodies.len(), 1);
    let bulb = &tree.bodies[0];
    assert!(bulb.center[1] < 0.0 && (bulb.radius - 0.02).abs() < 1e-9, "a 4 cm bulb below ground");
    assert_eq!(tree.leaves.len(), 5);
    assert_eq!(tree.flowers.len(), 1);
    assert!(tree.flowers[0].center[1] > 0.35);
    let geometry = finite(&p, &tree);
    let below = geometry.vertices.iter().filter(|v| v[1] < -0.001).count();
    assert!(below >= 6 * 8, "the bulb is meshed below ground with the bark");
    assert!(geometry.fruit.is_empty());
}

#[test]
fn climbers_twine_up_a_pole_or_spread_flat_across_a_wall() {
    let pole = project(json!({ "form": "climber", "height": 2.0, "stemDiameter": 0.006, "branches": 2, "twigs": 1, "leaves": 20,
        "leafSize": 0.07, "supportDiameter": 0.05 }));
    let tree = grow(&pole);
    let runners: Vec<_> = tree.segments.iter().filter(|s| s.id.starts_with("branch-") && !s.id.contains('/')).collect();
    assert_eq!(runners.len(), 2);
    for runner in &runners {
        assert!(runner.end[1] > 1.3 && runner.end[1] <= 2.0 + 1e-9, "runners climb toward the height");
        let path: Vec<_> = (0..=40).map(|k| plants_engine::grow::centerline(runner, k as f64 / 40.0)).collect();
        let near_pole = path.iter().skip(8).all(|pt| (pt[0].hypot(pt[2]) - 0.028).abs() < 0.02);
        assert!(near_pole, "{} twines close around the pole", runner.id);
    }
    finite(&pole, &tree);
    let wall = project(json!({ "form": "climber", "height": 2.0, "stemDiameter": 0.006, "branches": 3, "twigs": 0, "leaves": 20,
        "leafSize": 0.06, "wall": 0.3, "spread": 1.5 }));
    let ivy = grow(&wall);
    assert!(ivy.segments.iter().all(|s| s.end[0] <= 0.3 + 1e-9), "nothing passes through the wall");
    for leaf in &ivy.leaves {
        let normal = {
            let (a, b, c) = (leaf.points[0], leaf.points[1], leaf.points[2]);
            let (u, v) = ([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
            let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
            n[0].abs() / (n[0] * n[0] + n[1] * n[1] + n[2] * n[2]).sqrt()
        };
        assert!(normal > 0.99, "{} lies flat against the wall", leaf.id);
    }
    finite(&wall, &ivy);
}

fn reach(tree: &plants_engine::grow::Tree, side: f64) -> f64 {
    tree.segments.iter().filter(|s| s.parent.is_some()).map(|s| s.end[0] * side).fold(0.0, f64::max)
}

#[test]
fn self_shading_sheds_shaded_shoots_deterministically() {
    let base = json!({ "branches": 16, "twigs": 3, "twigDepth": 2, "lightElevation": 50 });
    let open = grow(&project(base.clone()));
    let mut shaded_input = base.clone();
    shaded_input["selfShading"] = json!(1);
    let shaded = grow(&project(shaded_input.clone()));
    assert!(shaded.segments.len() < open.segments.len(), "deep-shade shoots are shed");
    let ids: Vec<&str> = shaded.segments.iter().map(|s| s.id.as_str()).collect();
    assert!(ids.iter().all(|id| open.segments.iter().any(|s| s.id == *id)), "shedding never adds shoots");
    let again = grow(&project(shaded_input));
    assert_eq!(again.segments.iter().map(|s| (s.id.clone(), s.end)).collect::<Vec<_>>(),
        shaded.segments.iter().map(|s| (s.id.clone(), s.end)).collect::<Vec<_>>());
    let mut off = base;
    off["selfShading"] = json!(0);
    assert_eq!(grow(&project(off)).segments.iter().map(|s| s.end).collect::<Vec<_>>(),
        open.segments.iter().map(|s| s.end).collect::<Vec<_>>(), "zero self-shading leaves growth unchanged");
}

#[test]
fn a_neighbouring_crown_holds_back_growth_on_its_side() {
    let base = json!({ "branches": 16, "twigs": 2 });
    let open = grow(&project(base.clone()));
    let mut crowded = base;
    crowded["volumes"] = json!([{ "kind": "neighbor", "min": [1.5, 0, -6], "max": [9, 12, 6], "strength": 0.9 }]);
    let crowded = grow(&project(crowded));
    assert!(reach(&crowded, 1.0) < reach(&open, 1.0) * 0.8, "shorter toward the neighbour");
    assert!(reach(&crowded, -1.0) > reach(&open, -1.0) * 0.9, "the open side keeps growing");
}

#[test]
fn pruned_shoots_grow_until_the_cut_and_regrow_after_it() {
    let at = |age: f64, regrowth: f64| grow(&project(json!({ "branches": 6, "twigs": 2, "age": age, "regrowth": regrowth,
        "pruned": ["branch-3"], "prunedAt": { "branch-3": 0.5 } })));
    let before = at(0.4, 0.8);
    assert!(before.segments.iter().any(|s| s.id == "branch-3"), "not cut yet");
    assert!(!before.segments.iter().any(|s| s.id.contains("regrowth")));
    let soon = at(0.6, 0.8);
    let later = at(0.9, 0.8);
    assert!(!soon.segments.iter().any(|s| s.id == "branch-3"));
    let shoot = |tree: &plants_engine::grow::Tree, n: u32| tree.segments.iter()
        .find(|s| s.id == format!("branch-3/regrowth-{}", n)).cloned().expect("regrowth shoot");
    for n in 1..=2 {
        let (young, old) = (shoot(&soon, n), shoot(&later, n));
        assert_eq!(young.parent.as_deref(), Some("trunk"));
        assert!(old.end[1] - old.start[1] > 0.0, "regrowth rises");
        let length = |s: &plants_engine::grow::Segment| ((0..3).map(|a| (s.end[a] - s.start[a]).powi(2)).sum::<f64>()).sqrt();
        assert!(length(&old) > length(&young) * 1.5, "regrowth lengthens after the cut");
    }
    assert!(later.segments.iter().any(|s| s.id.starts_with("branch-3/regrowth-1/twig-")), "regrowth carries twigs");
    assert!(!at(0.9, 0.0).segments.iter().any(|s| s.id.contains("regrowth")), "no regrowth unless enabled");
}

fn dot3(a: Vec3, b: Vec3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

#[test]
fn shaped_flowers_loft_a_closed_corolla_with_outward_normals() {
    for shape in ["cup", "bell", "trumpet", "tube", "corona"] {
        let p = flowering(json!({ "inflorescence": "single", "petals": 5, "flowerSize": 0.05, "flowerAngle": 90,
            "flowerShape": shape }));
        let tree = grow(&p);
        assert!(!tree.flowers.is_empty());
        for flower in &tree.flowers {
            let corolla = flower.corolla.as_ref().expect(shape);
            let width = corolla.rings[0].len();
            assert!(corolla.rings.iter().all(|ring| ring.len() == width), "{shape}: rings share one width");
            let base = flower.center;
            for ring in &corolla.rings[1..corolla.rings.len() - 1] {
                for (point, normal) in ring {
                    assert!((dot3(*normal, *normal).sqrt() - 1.0).abs() < 1e-9, "{shape}: unit normals");
                    let offset = [point[0] - base[0], point[1] - base[1], point[2] - base[2]];
                    let along = dot3(offset, flower.normal);
                    let radial = [offset[0] - flower.normal[0] * along, offset[1] - flower.normal[1] * along,
                        offset[2] - flower.normal[2] * along];
                    assert!(dot3(*normal, radial) > 0.0, "{shape}: normals point away from the axis");
                }
            }
            let mouth = &corolla.rings[corolla.rings.len() - 1];
            assert!(mouth.iter().all(|(point, _)| dot3([point[0] - base[0], point[1] - base[1], point[2] - base[2]],
                flower.normal) > 0.0), "{shape}: the corolla opens along the flower normal");
            assert_eq!(flower.petals.is_empty(), shape != "corona", "{shape}: only the corona keeps flat petals");
            assert!(flower.disc.len() >= 6, "{shape}: stamens and a pistil");
        }
        let m = mesh(&p, &tree);
        assert!(!m.corolla.is_empty(), "{shape}: corolla faces");
        let count = m.vertices.len();
        assert!(m.corolla.iter().flatten().all(|&i| i >= 1 && i <= count));
    }
}

#[test]
fn flower_depth_lengthens_the_corolla_and_lod_simplifies_it() {
    let length = |depth: f64, lod: u32| {
        let p = flowering(json!({ "inflorescence": "single", "flowerShape": "bell", "flowerAngle": 90, "flowerDepth": depth,
            "lod": lod }));
        let tree = grow(&p);
        let flower = &tree.flowers[0];
        let rings = &flower.corolla.as_ref().unwrap().rings;
        let mouth = rings[rings.len() - 1].iter().map(|(point, _)| dot3([point[0] - flower.center[0],
            point[1] - flower.center[1], point[2] - flower.center[2]], flower.normal)).fold(0.0, f64::max);
        (mouth, rings.len() * rings[0].len())
    };
    let (short, detailed) = length(1.0, 0);
    let (long, _) = length(2.0, 0);
    let (_, simple) = length(1.0, 2);
    assert!((long / short - 2.0).abs() < 0.05, "depth 2 doubles the length ({short} -> {long})");
    assert!(simple * 3 < detailed, "lod 2 uses far fewer corolla vertices ({detailed} -> {simple})");
}

#[test]
fn composite_heads_and_flat_flowers_have_no_corolla() {
    for (inflorescence, shape) in [("head", "bell"), ("single", "flat")] {
        let p = flowering(json!({ "inflorescence": inflorescence, "flowerShape": shape }));
        assert!(grow(&p).flowers.iter().all(|flower| flower.corolla.is_none()), "{inflorescence} {shape}");
    }
}

#[test]
fn welded_junctions_start_children_on_the_parent_surface_without_hidden_caps() {
    let p = project(json!({ "height": 4, "branches": 3, "twigs": 0, "leaves": 0, "curvature": 0, "weld": 0.6 }));
    let tree = grow(&p);
    let welded = mesh(&p, &tree);
    let plain = mesh(&project(json!({ "height": 4, "branches": 3, "twigs": 0, "leaves": 0, "curvature": 0 })), &tree);
    assert_eq!(welded.wood.len(), plain.wood.len() - 3, "each welded branch drops its base cap");
    assert!(welded.vertices.iter().chain(&welded.normals).flatten().all(|v| v.is_finite()));
    assert!(welded.normals.iter().all(|n| ((n[0] * n[0] + n[1] * n[1] + n[2] * n[2]).sqrt() - 1.0).abs() < 1e-6));
    let trunk = &tree.segments[0];
    for part in welded.parts.iter().filter(|part| part.parent.as_deref() == Some("trunk")) {
        // The first ring sits on the trunk's surface: its distance from the trunk axis matches the trunk radius there.
        // Branches have 8 sides at full detail, plus one seam vertex: the first ring is 9 vertices.
        let seam = &welded.vertices[part.first..part.first + 9];
        for point in seam {
            let axial = (point[1] - trunk.start[1]) / (trunk.end[1] - trunk.start[1]);
            let radius = trunk.tip + (trunk.radius - trunk.tip) * (1.0 - axial).powf(1.25);
            let axis = plants_engine::grow::centerline(trunk, axial);
            let distance = (point[0] - axis[0]).hypot(point[2] - axis[2]);
            assert!((distance - radius).abs() < radius * 0.08, "{} seam {:.4} vs trunk {:.4}", part.id, distance, radius);
        }
        // Bark continues from the trunk: the seam's v is the trunk's v at the attachment, not 0.
        assert!(welded.uv[part.first][1] > 0.1, "{} bark continues from the trunk", part.id);
    }
}

#[test]
fn space_colonization_fills_the_crown_envelope_with_pipe_model_branches() {
    let p = project(json!({ "crown": "colonization", "crownShape": "ellipsoid", "height": 10, "spread": 1.0, "attractors": 600,
        "crownBase": 0.3, "leaves": 4 }));
    let tree = grow(&p);
    assert!(tree.segments.len() > 40, "a branching crown ({})", tree.segments.len());
    let again = grow(&p);
    assert_eq!(serde_json::to_string(&tree).unwrap(), serde_json::to_string(&again).unwrap(), "deterministic");
    let trunk = &tree.segments[0];
    assert!((trunk.end[1] - 3.0).abs() < 1e-9, "the bare trunk ends at the crown base");
    let reach = 10.0 * 0.3 * 1.0;
    for item in &tree.segments[1..] {
        assert!(item.end[1] <= 10.0 + 0.6 && item.end[0].hypot(item.end[2]) <= reach + 0.6, "{} stays in the envelope", item.id);
        let parent = tree.segments.iter().find(|s| Some(&s.id) == item.parent.as_ref()).unwrap();
        assert!(item.radius <= parent.radius + 1e-9, "{} is no thicker than its parent", item.id);
        assert!(plants_engine_segment_id_ok(&item.id), "{} is a valid segment ID", item.id);
    }
    assert!(!tree.leaves.is_empty());
    let sapling = grow(&project(json!({ "crown": "colonization", "height": 10, "attractors": 600, "age": 0.3 })));
    assert!(sapling.segments.len() < tree.segments.len(), "younger crowns have fewer branches");
    let cone = grow(&project(json!({ "crown": "colonization", "crownShape": "cone", "height": 10, "attractors": 600 })));
    let top_reach = |t: &plants_engine::grow::Tree| t.segments.iter().filter(|s| s.end[1] > 8.0).map(|s| s.end[0].hypot(s.end[2])).fold(0.0, f64::max);
    assert!(top_reach(&cone) < top_reach(&tree), "a cone is narrow at the top");
    let walled = grow(&project(json!({ "crown": "colonization", "height": 10, "attractors": 600, "wall": 0.5 })));
    assert!(walled.segments.iter().all(|s| s.end[0] <= 0.5 + 0.4), "the crown grows away from a wall");
    let pruned = grow(&project(json!({ "crown": "colonization", "height": 10, "attractors": 600, "pruned": ["branch-1"] })));
    assert!(pruned.segments.iter().all(|s| s.id != "branch-1" && !s.id.starts_with("branch-1/")));
    let geometry = mesh(&p, &tree);
    assert!(geometry.vertices.iter().flatten().all(|v| v.is_finite()));
}

fn plants_engine_segment_id_ok(id: &str) -> bool {
    let mut parts = id.split('/');
    let head = parts.next().unwrap();
    let rest: Vec<_> = parts.collect();
    let numbered = |s: &str, prefix: &str| s.strip_prefix(prefix).is_some_and(|n| !n.is_empty() && n.len() <= 3 && !n.starts_with('0') && n.chars().all(|c| c.is_ascii_digit()));
    numbered(head, "branch-") && rest.len() <= 12 && rest.iter().all(|s| numbered(s, "twig-"))
}

#[test]
fn bark_tiling_scales_and_offsets_only_the_bark_uvs() {
    let plain_project = project(json!({ "branches": 2, "leaves": 2 }));
    let tiled_project = project(json!({ "branches": 2, "leaves": 2, "barkTileU": 2, "barkTileV": 3, "barkOffsetU": 0.25,
        "barkOffsetV": 0.5 }));
    let tree = grow(&plain_project);
    let (plain, tiled) = (mesh(&plain_project, &tree), mesh(&tiled_project, &tree));
    assert_eq!(plain.vertices, tiled.vertices);
    let side: std::collections::HashSet<usize> = plain.wood.iter().filter(|face| face.len() == 4).flatten().map(|&i| i - 1).collect();
    assert!(!side.is_empty());
    for &i in &side {
        let ([u, v], [tu, tv]) = (plain.uv[i], tiled.uv[i]);
        assert!((tu - (u * 2.0 + 0.25)).abs() < 1e-9 && (tv - (v * 3.0 + 0.5)).abs() < 1e-9, "vertex {i}");
    }
    let leaves: Vec<usize> = plain.foliage.iter().flatten().map(|&i| i - 1).collect();
    assert!(leaves.iter().all(|&i| plain.uv[i] == tiled.uv[i]), "leaf UVs are unchanged");
}

#[test]
fn roots_run_out_from_the_trunk_base_without_changing_the_crown() {
    let plain = grow(&project(json!({ "branches": 6, "twigs": 2, "leaves": 3 })));
    let rooted_project = project(json!({ "branches": 6, "twigs": 2, "leaves": 3, "roots": 5, "rootFlare": 0.6, "buttress": 0.5 }));
    let rooted = grow(&rooted_project);
    let roots: Vec<_> = rooted.segments.iter().filter(|s| s.id.starts_with("root-")).collect();
    assert_eq!(roots.iter().map(|s| s.id.as_str()).collect::<Vec<_>>(), ["root-1", "root-2", "root-3", "root-4", "root-5"]);
    for root in &roots {
        assert_eq!(root.parent.as_deref(), Some("trunk"));
        assert!(root.start[1] > 0.0 && root.end[1].abs() < 1e-9, "{} starts on the trunk and ends at the ground", root.id);
        assert!(root.end[0].hypot(root.end[2]) > root.start[0].hypot(root.start[2]) + 0.5, "{} runs outward", root.id);
    }
    assert_eq!(rooted.segments.len(), plain.segments.len() + 5);
    assert_eq!(rooted.leaves.len(), plain.leaves.len(), "roots carry no leaves");
    assert!(rooted.segments.iter().zip(&plain.segments).all(|(a, b)| a.id == b.id && a.end == b.end), "the crown is unchanged");
    // The flare widens only the base of the trunk.
    let trunk = &rooted.segments[0];
    let plain_project = project(json!({ "branches": 6, "twigs": 2, "leaves": 3 }));
    assert!(plants_engine::mesh::radius_at(&rooted_project, trunk, 0.0) > 1.8 * plants_engine::mesh::radius_at(&plain_project, trunk, 0.0));
    assert!((plants_engine::mesh::radius_at(&rooted_project, trunk, 0.5) / plants_engine::mesh::radius_at(&plain_project, trunk, 0.5) - 1.0).abs() < 1e-3);
    let geometry = mesh(&rooted_project, &rooted);
    assert!(geometry.vertices.iter().chain(&geometry.normals).flatten().all(|v| v.is_finite()));
    assert!(geometry.parts.iter().any(|part| part.id == "root-3"));
    // Roots prune like branches, and herbs never grow them.
    let pruned = grow(&project(json!({ "branches": 6, "roots": 5, "pruned": ["root-2"] })));
    assert!(pruned.segments.iter().all(|s| s.id != "root-2") && pruned.segments.iter().any(|s| s.id == "root-3"));
    let herb = grow(&project(json!({ "form": "stem", "height": 0.4, "stemDiameter": 0.006, "roots": 5 })));
    assert!(herb.segments.iter().all(|s| !s.id.starts_with("root-")));
}

#[test]
fn palms_grow_an_unbranched_trunk_with_a_crown_of_fronds() {
    for frond_type in ["pinnate", "fan"] {
        let p = project(json!({ "form": "palm", "height": 8, "stemDiameter": 0.3, "branches": 12, "frondType": frond_type,
            "frondLength": 3, "leaves": 20, "leafSize": 0.7, "fruit": "round", "fruitCount": 5, "fruitSize": 0.2 }));
        let tree = grow(&p);
        let trunk = &tree.segments[0];
        assert!((trunk.end[1] - 8.0).abs() < 1e-6 && (trunk.radius - 0.15).abs() < 1e-9, "{frond_type}: trunk height and radius");
        let fronds: Vec<_> = tree.segments.iter().filter(|s| s.parent.as_deref() == Some("trunk")).collect();
        assert_eq!(fronds.len(), 12, "{frond_type}: one segment per frond");
        assert_eq!(tree.segments.len(), 13, "{frond_type}: no branches or twigs");
        assert!(fronds.iter().all(|f| f.start[1] > 7.5), "{frond_type}: fronds leave the top of the trunk");
        assert!(fronds.iter().any(|f| f.end[1] > f.start[1]) && fronds.iter().any(|f| f.end[1] < f.start[1]),
            "{frond_type}: new fronds rise, old ones droop");
        assert_eq!(tree.leaves.len(), 12 * if frond_type == "fan" { 20 } else { 40 });
        if frond_type == "fan" {
            // Every fan segment starts at its frond's tip.
            for leaf in &tree.leaves {
                let frond = fronds.iter().find(|f| f.id == leaf.parent).unwrap();
                assert!(plants_engine::grow::hypot(plants_engine::grow::subtract(leaf.points[0], frond.end)) < 1e-9);
            }
        }
        assert_eq!(tree.fruit.len(), 5, "{frond_type}: fruit at the crown");
        assert!(tree.fruit.iter().all(|f| f.center[1] < 8.0 && f.center[1] > 7.0 && f.center[0].hypot(f.center[2]) > 0.1));
        let m = mesh(&p, &tree);
        assert!(m.vertices.iter().flatten().all(|v| v.is_finite()));
    }
}

#[test]
fn cacti_grow_ribbed_stems_arms_pads_and_spines() {
    let columnar = project(json!({ "form": "cactus", "height": 6, "stemDiameter": 0.5, "branches": 3, "ribs": 12,
        "inflorescence": "single" }));
    let tree = grow(&columnar);
    let ids: Vec<&str> = tree.segments.iter().map(|s| s.id.as_str()).collect();
    assert_eq!(ids, ["trunk", "branch-1", "branch-1/twig-1", "branch-2", "branch-2/twig-1", "branch-3", "branch-3/twig-1"]);
    assert!(tree.leaves.is_empty(), "cacti have no leaves");
    for arm in tree.segments.iter().filter(|s| s.id.ends_with("twig-1")) {
        assert!(arm.end[1] - arm.start[1] > 0.5 && arm.start[0].hypot(arm.start[2]) > 0.4, "{} rises beside the trunk", arm.id);
    }
    assert_eq!(tree.flowers.len(), 4, "a flower on the trunk and on every arm");
    let m = mesh(&columnar, &tree);
    assert!(!m.spines.is_empty() && m.spines.iter().all(|face| face.len() == 3));
    // Ribs: vertices around a ring alternate between crest and groove radii.
    let trunk = &tree.segments[0];
    let radii: Vec<f64> = m.vertices.iter().filter(|v| (v[1] - 3.0).abs() < 0.3).map(|v| v[0].hypot(v[2]))
        .filter(|&r| r < trunk.radius * 1.01).collect();
    let (low, high) = radii.iter().fold((f64::MAX, 0.0f64), |(a, b), &r| (a.min(r), b.max(r)));
    assert!(high > 0.24 && low < high * 0.92, "ribbed: {low} .. {high}");
    assert!(m.vertices.iter().map(|v| v[1]).fold(0.0, f64::max) < 6.0 + 0.03 + 1e-6, "the dome (plus spines) stays within the height");
    assert!(mesh(&project(json!({ "form": "cactus", "height": 6, "stemDiameter": 0.5, "branches": 3, "lod": 2 })), &tree)
        .parts.iter().any(|part| part.id == "branch-1/twig-1"), "arms survive LOD 2");

    let pads = project(json!({ "form": "cactus", "cactusShape": "pads", "stemDiameter": 0.3, "branches": 6, "spineLength": 0 }));
    let tree = grow(&pads);
    assert_eq!(tree.segments.len(), 7);
    let first = &tree.segments[0];
    assert!((first.end[1] - 0.42).abs() < 1e-9, "a pad is 1.4 times as long as it is wide");
    let m = mesh(&pads, &tree);
    let part = &m.parts[0];
    let points = &m.vertices[part.first..part.first + part.count];
    let (x, z) = points.iter().fold((0.0f64, 0.0f64), |(x, z), v| (x.max(v[0].abs()), z.max(v[2].abs())));
    assert!(x.min(z) < x.max(z) * 0.35, "pads are flat ({x} x {z})");

    let barrel = grow(&project(json!({ "form": "cactus", "cactusShape": "globular", "height": 0.5, "stemDiameter": 0.5, "branches": 2 })));
    assert_eq!(barrel.segments.len(), 3);
    assert!(barrel.segments[1..].iter().all(|s| s.end[1] < 0.5 && s.start[1] < 0.1), "offsets cluster at the base");
}

#[test]
fn bamboo_grows_ringed_culms_with_side_branches_and_leaf_sprays() {
    let p = project(json!({ "form": "bamboo", "height": 6, "stemDiameter": 0.06, "branches": 8, "clump": 0.6, "internodes": 12,
        "leaves": 5 }));
    let tree = grow(&p);
    let culms: Vec<_> = tree.segments.iter().filter(|s| s.parent.as_deref() == Some("trunk")).collect();
    assert_eq!(culms.len(), 8);
    assert!(culms.iter().all(|c| c.end[1] > 6.0 * 0.6 && c.start[0].hypot(c.start[2]) <= 0.3 + 1e-9), "tall culms from the clump");
    let twigs: Vec<_> = tree.segments.iter().filter(|s| s.id.contains("/twig-")).collect();
    assert_eq!(twigs.len(), 8 * (12 - 4), "side branches from the upper two thirds of the nodes");
    assert!(twigs.iter().all(|t| t.start[1] > 1.0), "no side branches low on the culms");
    assert_eq!(tree.leaves.len(), twigs.len() * 5);
    assert!(tree.leaves.iter().all(|leaf| leaf.parent.contains("/twig-")));
    // Node rings: the culm is wider at each node than between nodes.
    let culm = culms[0];
    let at_node = plants_engine::mesh::radius_at(&p, culm, 6.0 / 12.0);
    let between = plants_engine::mesh::radius_at(&p, culm, 6.5 / 12.0);
    assert!(at_node > between * 1.05, "node ring {at_node} vs {between}");
    let running = grow(&project(json!({ "form": "bamboo", "bambooHabit": "running", "branches": 8, "clump": 0.6 })));
    let reach = |tree: &plants_engine::grow::Tree| tree.segments.iter().filter(|s| s.parent.as_deref() == Some("trunk"))
        .map(|s| s.start[0].hypot(s.start[2])).fold(0.0, f64::max);
    assert!(reach(&running) > reach(&tree) * 2.0, "running bamboo spreads wider");
    assert!(mesh(&p, &tree).vertices.iter().flatten().all(|v| v.is_finite()));
}

#[test]
fn colliders_follow_the_thickest_wood_within_the_count() {
    let p = project(json!({ "branches": 20, "twigs": 3, "spineNodes": 3, "colliders": 12 }));
    let tree = grow(&p);
    let m = mesh(&p, &tree);
    assert_eq!(m.colliders.len(), 12);
    let trunk = &tree.segments[0];
    let volume = |c: &plants_engine::mesh::Collider| plants_engine::grow::hypot(plants_engine::grow::subtract(c.end, c.start)) * c.radius * c.radius;
    assert!(m.colliders.windows(2).all(|w| volume(&w[0]) >= volume(&w[1])), "largest first");
    assert_eq!(m.colliders[0].start, trunk.start, "the trunk's first span comes first");
    for collider in &m.colliders {
        let id = collider.id.split('#').next().unwrap();
        let item = tree.segments.iter().find(|s| s.id == id).expect("named after its segment");
        assert!(item.radius >= trunk.radius * 0.25, "{} is thick enough", collider.id);
        assert!(!id.contains('/'), "no twigs at the default threshold");
    }
    // Spans follow a curved segment: three spine nodes give four capsules that meet end to end.
    let spans: Vec<_> = m.colliders.iter().filter(|c| c.id.starts_with("trunk#")).collect();
    assert!(spans.len() >= 2);
    assert!(mesh(&project(json!({ "branches": 20 })), &tree).colliders.is_empty(), "off by default");
}

#[test]
fn bark_relief_knots_and_moss_add_close_up_detail_only_at_lod_zero() {
    let plain = project(json!({ "branches": 8, "lod": 0 }));
    let rich = project(json!({ "branches": 8, "lod": 0, "barkStyle": "plated", "barkRelief": 0.2, "knots": 0.8, "moss": 0.6 }));
    let (a, b) = (mesh(&plain, &grow(&plain)), mesh(&rich, &grow(&rich)));
    assert!(b.vertices.len() > a.vertices.len(), "relief and knots add rings and sides");
    assert!(a.moss.is_empty() && !b.moss.is_empty());
    assert!(b.normals.iter().all(|n| (n.iter().map(|x| x * x).sum::<f64>().sqrt() - 1.0).abs() < 1e-6));
    let faces = |m: &plants_engine::mesh::Mesh| m.wood.len() + m.moss.len();
    // Moss only moves bark faces; it is the north side of the plant (-Z) that gets it.
    let mossy = project(json!({ "branches": 8, "lod": 0, "moss": 0.6 }));
    let c = mesh(&mossy, &grow(&mossy));
    assert_eq!(faces(&c), a.wood.len());
    let mean_z = c.moss.iter().map(|f| c.normals[f[0] - 1][2]).sum::<f64>() / c.moss.len() as f64;
    assert!(mean_z < 0.0, "moss faces north on average ({mean_z})");
    // LOD 1 keeps plain tubes.
    let lod1 = |p: &Project| { let mut p = p.clone(); p.lod = 1; mesh(&p, &grow(&p)).vertices.len() };
    assert_eq!(lod1(&plain), lod1(&rich));
    // Deterministic.
    assert_eq!(mesh(&rich, &grow(&rich)).vertices, b.vertices);
    // Growth animation: each part keeps its vertex count at every maturity.
    let mut young = rich.clone();
    young.age = 0.4;
    let y = mesh(&young, &grow(&young));
    for part in &y.parts {
        let mature = b.parts.iter().find(|q| q.id == part.id).expect("young parts exist when mature");
        assert_eq!(part.count, mature.count, "{}", part.id);
    }
}

#[test]
fn bark_relief_keeps_tubes_closed_at_the_seam() {
    let p = project(json!({ "branches": 4, "lod": 0, "barkRelief": 0.25, "barkTileU": 1.3 }));
    let tree = grow(&p);
    let m = mesh(&p, &tree);
    let trunk = &m.parts[0];
    // The trunk's first ring: the seam vertex repeats side 0's position.
    let ring: Vec<_> = m.vertices[trunk.first..trunk.first + 200].to_vec();
    let sides = (1..ring.len()).find(|&i| plants_engine::grow::hypot(plants_engine::grow::subtract(ring[i], ring[0])) < 1e-9).unwrap();
    assert!(sides >= 12);
    for k in [0.0f64, 0.37, 0.71, 0.99] {
        let h = plants_engine::bark::bark_height(k, k * 0.5, "plated");
        assert!((0.0..=1.0).contains(&h));
    }
}

#[test]
fn climbers_climb_obstacle_boxes_without_entering_them() {
    use plants_engine::grow::{centerline, overlaps_card};
    let building = json!({ "kind": "obstacle", "min": [0.3, 0.0, -2.0], "max": [3.3, 4.0, 2.0] });
    let pergola = json!([
        { "kind": "obstacle", "min": [0.2, 0.0, -0.06], "max": [0.32, 2.4, 0.06] },
        { "kind": "obstacle", "min": [0.0, 2.4, -0.1], "max": [3.12, 2.6, 0.1] },
        { "kind": "obstacle", "min": [0.4, 2.6, -0.3], "max": [0.5, 2.7, 2.8] } ]);
    for (volumes, top) in [(json!([building]), 4.0), (pergola, 2.4)] {
        let p = project(json!({ "form": "climber", "height": 5, "branches": 6, "spread": 1, "leaves": 80, "volumes": volumes }));
        let tree = grow(&p);
        let runners: Vec<_> = tree.segments.iter().filter(|s| s.id.starts_with("branch-") && !s.id.contains('/')).collect();
        assert_eq!(runners.len(), 6);
        let mut climbed = 0;
        for runner in &runners {
            let points: Vec<Vec3> = (0..=100).map(|k| centerline(runner, k as f64 / 100.0)).collect();
            for point in &points {
                for v in &p.volumes {
                    let inside = (0..3).all(|a| point[a] > v.min[a] + 1e-3 && point[a] < v.max[a] - 1e-3);
                    assert!(!inside, "{} passes through a box at {:?} nodes {}", runner.id, point, runner.nodes.as_ref().map_or(0, |n| n.len()));
                }
            }
            if points.iter().any(|q| q[1] > top) {
                climbed += 1;
            }
        }
        assert!(climbed >= 4, "most runners reach the top ({climbed})");
        assert!(tree.leaves.len() > 50);
        for leaf in &tree.leaves {
            assert!(!p.volumes.iter().any(|v| overlaps_card(&leaf.points, v)), "{} is inside a box", leaf.id);
        }
        // Deterministic, and pruning a runner removes it.
        assert_eq!(serde_json::to_string(&grow(&p)).unwrap(), serde_json::to_string(&tree).unwrap());
        let mut pruned = p.clone();
        pruned.pruned = vec!["branch-2".into()];
        assert!(!grow(&pruned).segments.iter().any(|s| s.id == "branch-2"));
    }
}
