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

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub seed: i64,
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
    #[serde(default)]
    pub volumes: Vec<Volume>,
    pub graph: Graph,
    #[serde(default)]
    pub pruned: Vec<String>,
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
