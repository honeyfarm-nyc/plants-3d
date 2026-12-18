//! Project settings as normalised by `project()` in src/project.js. Validation happens in JavaScript.
use serde::Deserialize;
use std::collections::HashMap;

pub type Vec3 = [f64; 3];

#[derive(Debug, Clone, Deserialize)]
pub struct Volume {
    pub kind: String,
    pub min: Vec3,
    pub max: Vec3,
    #[serde(default)]
    pub strength: Option<f64>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Graph {
    pub branches: String,
    pub twigs: String,
    pub leaves: String,
}

/// Seasonal foliage profile; colours are applied by the exporters and renderers, not the engine.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Season {
    pub coverage: f64,
    #[serde(default = "full")]
    pub leaf_scale: f64,
}

fn full() -> f64 {
    1.0
}

fn overhead() -> f64 {
    90.0
}

fn one() -> u32 {
    1
}

fn woody() -> String {
    "woody".into()
}

fn stem_diameter() -> f64 {
    0.01
}

fn leaf_width() -> f64 {
    0.48
}

fn leaf_angle() -> f64 {
    30.0
}

fn no_flowers() -> String {
    "none".into()
}

fn flower_size() -> f64 {
    0.04
}

fn petals() -> u32 {
    5
}

fn florets() -> u32 {
    12
}

fn floret_spacing() -> f64 {
    0.015
}

fn flower_angle() -> f64 {
    60.0
}

fn flat_flower() -> String {
    "flat".into()
}

fn clumping() -> String {
    "clumping".into()
}

fn internodes() -> u32 {
    14
}

fn columnar() -> String {
    "columnar".into()
}

fn ribs() -> u32 {
    12
}

fn rib_depth() -> f64 {
    0.12
}

fn spine_length() -> f64 {
    0.03
}

fn furrowed() -> String {
    "furrowed".into()
}

fn collider_min() -> f64 {
    0.25
}

fn pinnate() -> String {
    "pinnate".into()
}

fn frond_length() -> f64 {
    3.0
}

fn root_size() -> f64 {
    0.45
}

fn one_f64() -> f64 {
    1.0
}

fn half() -> f64 {
    0.5
}

fn stalk_length() -> f64 {
    0.25
}

fn card() -> String {
    "card".into()
}

fn spiral() -> String {
    "spiral".into()
}

fn fruit_size() -> f64 {
    0.05
}

fn clump() -> f64 {
    0.15
}

fn support_diameter() -> f64 {
    0.05
}

fn procedural() -> String {
    "procedural".into()
}

fn ellipsoid() -> String {
    "ellipsoid".into()
}

fn attractors() -> u32 {
    800
}

fn crown_base() -> f64 {
    0.35
}

fn no_fruit() -> String {
    "none".into()
}

#[derive(Debug, Clone, Deserialize)]
pub struct BranchLevel {
    pub count: u32,
    pub length: f64,
    pub angle: f64,
    pub rotation: f64,
    pub curvature: f64,
    pub taper: f64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct TrunkFork {
    pub height: f64,
    pub angle: f64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct DrawnBranch {
    pub id: String,
    pub parent: String,
    pub attachment: f64,
    pub radius: f64,
    pub points: Vec<Vec3>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    #[serde(default)]
    pub drawn_branches: Vec<DrawnBranch>,
    #[serde(default)]
    pub branch_levels: Vec<BranchLevel>,
    #[serde(default)]
    pub branch_profile: Option<String>,
    #[serde(default)]
    pub trunk_fork: Option<TrunkFork>,
    pub seed: i64,
    /// Growth form: "woody" (trees and shrubs), "stem" (soft herbaceous stem), or "rosette" (basal rosette).
    #[serde(default = "woody")]
    pub form: String,
    /// Stem diameter in metres for the stem and rosette forms (woody forms derive radius from height).
    #[serde(default = "stem_diameter")]
    pub stem_diameter: f64,
    /// Leaf card width as a fraction of its length; 0.48 is the original card.
    #[serde(default = "leaf_width")]
    pub leaf_width: f64,
    /// Leaf elevation above horizontal in degrees for the stem and rosette forms.
    #[serde(default = "leaf_angle")]
    pub leaf_angle: f64,
    /// Flower arrangement: "none", "single", "spike", "raceme", "umbel", or "head" (composite, e.g. sunflower).
    #[serde(default = "no_flowers")]
    pub inflorescence: String,
    /// Diameter of one open flower (or of a whole composite head) in metres.
    #[serde(default = "flower_size")]
    pub flower_size: f64,
    /// Petals per flower; ray petals on composite heads.
    #[serde(default = "petals")]
    pub petals: u32,
    /// Flowers per spike, raceme, or umbel; disc florets on composite heads.
    #[serde(default = "florets")]
    pub florets: u32,
    /// Distance between flowers along a spike or raceme, and umbel ray length scale, in metres.
    #[serde(default = "floret_spacing")]
    pub floret_spacing: f64,
    /// Flower face tilt in degrees: 90 faces the sky (or the axis tip), 0 faces outward, -90 nods down.
    #[serde(default = "flower_angle")]
    pub flower_angle: f64,
    /// Flower shape: "flat" (open petals), "cup", "bell", "trumpet", "tube", or "corona" (petals around a trumpet).
    #[serde(default = "flat_flower")]
    pub flower_shape: String,
    /// Corolla length as a multiple of the shape's usual proportion.
    #[serde(default = "one_f64")]
    pub flower_depth: f64,
    /// How far the corolla mouth and its lobes turn outward, 0-1.
    #[serde(default = "half")]
    pub flower_flare: f64,
    /// Length of the flowering stalk (scape) that rises from a rosette, in metres.
    #[serde(default = "stalk_length")]
    pub stalk_length: f64,
    /// Leaf outline: "card" (the classic quad), or a named profile such as "ovate" or "lanceolate".
    #[serde(default = "card")]
    pub leaf_shape: String,
    /// Custom outline: blade half-widths (0-1) from base to tip, evenly spaced. Overrides `leaf_shape`.
    #[serde(default)]
    pub leaf_profile: Vec<f64>,
    /// Leaf stalk length as a fraction of the blade length.
    #[serde(default)]
    pub petiole: f64,
    /// Blade curvature: positive bends the tip down, negative curls it up.
    #[serde(default)]
    pub leaf_droop: f64,
    #[serde(default)]
    pub leaf_facing: f64,
    /// V-fold along the midrib: 0 flat, 1 sharply folded.
    #[serde(default)]
    pub leaf_fold: f64,
    /// Toothed margin depth, 0-1.
    #[serde(default)]
    pub serration: f64,
    /// Leaf arrangement on stems and shoots: "spiral", "alternate", "opposite", or "whorled".
    #[serde(default = "spiral")]
    pub phyllotaxis: String,
    /// Flower and fruit clusters per flowering shoot: 1 at the tip; more are spread along the shoot.
    #[serde(default = "one")]
    pub clusters: u32,
    /// Fruit kind: "none", "round" (apples, cherries, berries), "pod" (beans), or "cone" (pine cones).
    #[serde(default = "no_fruit")]
    pub fruit: String,
    /// Fruit diameter in metres.
    #[serde(default = "fruit_size")]
    pub fruit_size: f64,
    /// Fruits per cluster.
    #[serde(default = "one")]
    pub fruit_count: u32,
    /// Grass clump (tuft) diameter in metres.
    #[serde(default = "clump")]
    pub clump: f64,
    /// Diameter in metres of the pole a climber twines around (when no wall is set).
    #[serde(default = "support_diameter")]
    pub support_diameter: f64,
    /// Leaf thickness as a fraction of leaf width (succulent leaves); 0 is a thin blade.
    #[serde(default)]
    pub leaf_thickness: f64,
    /// Welded branch junctions: 0 keeps overlapping tubes; above 0 child branches start on their parent's surface
    /// with a collar this wide (fraction of their radius), blended normals, and continuous bark UVs.
    #[serde(default)]
    pub weld: f64,
    /// Palms: "pinnate" (feather) fronds with leaflet pairs, or "fan" (palmate) fronds with a fan of segments at the
    /// end of a bare stalk; frond length in metres.
    #[serde(default = "pinnate")]
    pub frond_type: String,
    #[serde(default = "frond_length")]
    pub frond_length: f64,
    /// Cacti: "columnar" (saguaro, with `branches` arms), "globular" (barrel, with `branches` offsets) or "pads"
    /// (prickly pear, `branches` pads); `ribs` and `rib_depth` shape the stems; areoles carry spines of `spine_length`.
    #[serde(default = "columnar")]
    pub cactus_shape: String,
    /// Bamboo: "clumping" culms packed within `clump`, or "running" culms spread over several times that width;
    /// `internodes` per culm (the node rings and branch sites).
    #[serde(default = "clumping")]
    pub bamboo_habit: String,
    #[serde(default = "internodes")]
    pub internodes: u32,
    #[serde(default = "ribs")]
    pub ribs: u32,
    #[serde(default = "rib_depth")]
    pub rib_depth: f64,
    #[serde(default = "spine_length")]
    pub spine_length: f64,
    /// Trunk flare at the ground (0-1), and woody roots: count, base radius as a fraction of the trunk's, length as a
    /// multiple of the default, and buttress (0-1: roots start higher and are tall, narrow planks near the trunk).
    /// Collision capsules for game engines: at most `colliders` (0 = none) for wood at least `collider_min` of the
    /// trunk's base radius thick.
    #[serde(default)]
    pub colliders: u32,
    /// Bark style shared with the procedural texture: "furrowed", "plated" or "smooth"; at LOD 0 `bark_relief` (fraction
    /// of the radius) carves it into the trunk and limbs. `knots` (0-1) raises collars where branches leave and pruned
    /// knots; `moss` (0-1) moves north-facing, low, up-facing bark into the moss surface.
    #[serde(default = "furrowed")]
    pub bark_style: String,
    #[serde(default)]
    pub bark_relief: f64,
    #[serde(default)]
    pub knots: f64,
    #[serde(default)]
    pub moss: f64,
    #[serde(default = "collider_min")]
    pub collider_min: f64,
    #[serde(default)]
    pub root_flare: f64,
    #[serde(default)]
    pub roots: u32,
    #[serde(default)]
    pub underground_roots: u32,
    #[serde(default)]
    pub root_depth: f64,
    #[serde(default = "root_size")]
    pub root_size: f64,
    #[serde(default = "one_f64")]
    pub root_spread: f64,
    #[serde(default)]
    pub buttress: f64,
    /// Woody crown generator: "procedural" (the classic branches and twigs) or "colonization" (space colonization).
    #[serde(default = "procedural")]
    pub crown: String,
    /// Space-colonization crown envelope: "ellipsoid", "cone", "dome", "column", or "vase".
    #[serde(default = "ellipsoid")]
    pub crown_shape: String,
    /// Attraction points scattered in the crown envelope.
    #[serde(default = "attractors")]
    pub attractors: u32,
    /// Where the crown starts, as a fraction of the plant's height.
    #[serde(default = "crown_base")]
    pub crown_base: f64,
    /// Flowering stalks rising from a rosette, succulent, bulb, or grass clump.
    #[serde(default = "one")]
    pub stalks: u32,
    pub height: f64,
    pub age: f64,
    pub branches: u32,
    pub spread: f64,
    pub curvature: f64,
    pub twigs: u32,
    #[serde(default = "one")]
    pub twig_depth: u32,
    #[serde(default = "one")]
    pub spine_nodes: u32,
    #[serde(default)]
    pub gnarl: f64,
    #[serde(default)]
    pub gravity: f64,
    #[serde(default)]
    pub phototropism: f64,
    #[serde(default)]
    pub light_azimuth: f64,
    #[serde(default = "overhead")]
    pub light_elevation: f64,
    pub leaves: u32,
    pub leaf_size: f64,
    pub wall: Option<f64>,
    pub shade: f64,
    pub lod: u32,
    /// Bark texture repeats around (u) and per metre along (v) each branch, and their offsets.
    #[serde(default = "one_f64")]
    pub bark_tile_u: f64,
    #[serde(default = "one_f64")]
    pub bark_tile_v: f64,
    #[serde(default)]
    pub bark_offset_u: f64,
    #[serde(default)]
    pub bark_offset_v: f64,
    #[serde(default)]
    pub volumes: Vec<Volume>,
    pub graph: Graph,
    #[serde(default)]
    pub pruned: Vec<String>,
    /// Maturity at which each pruned segment was cut. Before it the segment grows normally; a pruned ID without
    /// an entry is cut from the start.
    #[serde(default)]
    pub pruned_at: HashMap<String, f64>,
    /// Self-shading strength, 0-1: shaded shoots grow shorter and the darkest are shed over successive growth steps.
    #[serde(default)]
    pub self_shading: f64,
    /// Regrowth vigour after pruning, 0-1: each cut sprouts two replacement shoots that lengthen after the cut.
    #[serde(default)]
    pub regrowth: f64,
    #[serde(default)]
    pub pinned: HashMap<String, Vec3>,
    #[serde(default)]
    pub bends: HashMap<String, Vec3>,
    #[serde(default)]
    pub spines: HashMap<String, Vec<Vec3>>,
    #[serde(default)]
    pub season: Option<String>,
    #[serde(default)]
    pub seasons: HashMap<String, Season>,
}
