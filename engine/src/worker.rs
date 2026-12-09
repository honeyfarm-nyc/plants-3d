//! Request handling shared by the native worker binary and the WebAssembly module.
//! Protocol matches the former Python worker: one JSON request in, one JSON response out.
use crate::grow::grow;
use crate::mesh::mesh;
use crate::project::Project;
use serde::Deserialize;
use serde_json::{json, Value};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Request {
    project: Project,
    ages: Vec<f64>,
    #[serde(default)]
    backend: Option<String>,
    #[serde(default)]
    include_mesh: bool,
    #[serde(default)]
    summary: bool,
}

pub fn generate(request: &Value) -> Result<Value, String> {
    let request: Request = serde_json::from_value(request.clone()).map_err(|e| format!("Invalid request: {e}"))?;
    match request.backend.as_deref() {
        None | Some("auto") | Some("cpu") | Some("rust") => {}
        Some("cuda") => return Err("CUDA generation is not available in the Rust engine yet".into()),
        Some(other) => return Err(format!("Unknown generation backend {other}")),
    }
    if request.ages.is_empty() || request.ages.len() > 120 || request.ages.iter().any(|a| !(0.0..=1.0).contains(a)) {
        return Err("Expected between 1 and 120 maturity values in [0, 1]".into());
    }
    let frames: Vec<Project> = request.ages.iter().map(|&age| Project { age, ..request.project.clone() }).collect();
    if request.summary {
        let summary: Vec<Value> = frames.iter().map(|p| {
            let tree = grow(p);
            json!({ "trunkHeight": tree.segments.first().map_or(0.0, |s| s.end[1]),
                    "segments": tree.segments.len(), "leaves": tree.leaves.len() })
        }).collect();
        return Ok(json!({ "backend": "rust", "frames": summary }));
    }
    let trees: Vec<_> = frames.iter().map(grow).collect();
    let mut result = json!({ "backend": "rust", "trees": trees });
    if request.include_mesh {
        let meshes: Vec<_> = frames.iter().zip(&trees).map(|(p, t)| mesh(p, t)).collect();
        result["meshes"] = json!(meshes);
    }
    Ok(result)
}

/// Handles one protocol line and returns the response line (without a newline).
pub fn respond(line: &str) -> String {
    let parsed: Result<Value, _> = serde_json::from_str(line);
    let (id, outcome) = match parsed {
        Ok(value) => (value.get("id").cloned().unwrap_or(Value::Null), generate(&value)),
        Err(error) => (Value::Null, Err(format!("Invalid JSON: {error}"))),
    };
    match outcome {
        Ok(result) => json!({ "id": id, "result": result }).to_string(),
        Err(error) => json!({ "id": id, "error": error }).to_string(),
    }
}
