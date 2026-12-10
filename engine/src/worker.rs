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
    /// Return meshes as raw little-endian buffers after the JSON header line (see `respond_frame`).
    #[serde(default)]
    binary: bool,
}

pub fn generate(request: &Value) -> Result<Value, String> {
    let request: Request = serde_json::from_value(request.clone()).map_err(|e| format!("Invalid request: {e}"))?;
    let mut binary = Vec::new();
    let text = run(Request { binary: false, ..request }, &mut binary)?;
    serde_json::from_str(&text).map_err(|e| e.to_string())
}

/// Runs a request. With `binary`, each mesh's vertices, UVs, normals, and face groups go into `buffer` and the mesh in
/// the result describes where (`mesh_header`); otherwise meshes are plain JSON.
/// Returns the result as JSON text, serialized straight from the structs (no intermediate `Value` tree).
fn run(request: Request, buffer: &mut Vec<u8>) -> Result<String, String> {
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
        return Ok(json!({ "backend": "rust", "frames": summary }).to_string());
    }
    let trees: Vec<_> = frames.iter().map(grow).collect();
    let text = |e: serde_json::Error| e.to_string();
    let mut result = String::from("{\"backend\":\"rust\",\"trees\":");
    result.push_str(&serde_json::to_string(&trees).map_err(text)?);
    if request.include_mesh {
        let meshes: Vec<_> = frames.iter().zip(&trees).map(|(p, t)| mesh(p, t)).collect();
        result.push_str(",\"meshes\":");
        result.push_str(&if request.binary {
            serde_json::to_string(&meshes.iter().map(|m| mesh_header(m, buffer)).collect::<Vec<_>>())
        } else {
            serde_json::to_string(&meshes)
        }.map_err(text)?);
    }
    result.push('}');
    Ok(result)
}

/// Appends little-endian values to the buffer, 8-byte aligned, and returns [byte offset, count].
fn put<T, const N: usize>(buffer: &mut Vec<u8>, values: impl Iterator<Item = T>, bytes: fn(T) -> [u8; N]) -> Value {
    while buffer.len() % 8 != 0 {
        buffer.push(0);
    }
    let offset = buffer.len();
    let mut count = 0;
    for value in values {
        buffer.extend_from_slice(&bytes(value));
        count += 1;
    }
    json!([offset, count])
}

/// A mesh as JSON for its small parts (parts, colliders) plus buffer locations for its arrays: positions, UVs, and normals
/// as float64 (exact, like JSON numbers), and each face group as uint32 polygon sizes and 1-based uint32 indices.
#[derive(serde::Serialize)]
struct MeshHeader<'a> {
    parts: &'a [crate::mesh::Part],
    #[serde(skip_serializing_if = "<[_]>::is_empty")]
    colliders: &'a [crate::mesh::Collider],
    buffers: Value,
}

fn mesh_header<'a>(m: &'a crate::mesh::Mesh, buffer: &mut Vec<u8>) -> MeshHeader<'a> {
    let f64s: fn(f64) -> [u8; 8] = f64::to_le_bytes;
    let u32s: fn(u32) -> [u8; 4] = u32::to_le_bytes;
    let vertices = put(buffer, m.vertices.iter().flatten().copied(), f64s);
    let uv = put(buffer, m.uv.iter().flatten().copied(), f64s);
    let normals = put(buffer, m.normals.iter().flatten().copied(), f64s);
    let mut groups = serde_json::Map::new();
    for (name, faces, always) in [("wood", &m.wood, true), ("foliage", &m.foliage, true), ("petals", &m.petals, true),
        ("florets", &m.florets, true), ("fruit", &m.fruit, true), ("corolla", &m.corolla, true), ("spines", &m.spines, true),
        ("moss", &m.moss, false)] {
        if !always && faces.is_empty() {
            continue;
        }
        let sizes = put(buffer, faces.iter().map(|f| f.len() as u32), u32s);
        let indices = put(buffer, faces.iter().flatten().map(|&i| i as u32), u32s);
        groups.insert(name.into(), json!({ "sizes": sizes, "indices": indices }));
    }
    MeshHeader { parts: &m.parts, colliders: &m.colliders,
        buffers: json!({ "vertices": vertices, "uv": uv, "normals": normals, "faces": groups }) }
}

/// Handles one protocol line and returns the response frame: a JSON line ending in a newline, followed (only when the
/// request asked for `binary`) by `binary` bytes of mesh buffers that the line's meshes point into.
pub fn respond_frame(line: &str) -> Vec<u8> {
    let parsed: Result<Value, _> = serde_json::from_str(line);
    let mut buffer = Vec::new();
    let (id, outcome) = match parsed {
        Ok(value) => (value.get("id").cloned().unwrap_or(Value::Null),
            serde_json::from_value::<Request>(value).map_err(|e| format!("Invalid request: {e}")).and_then(|r| run(r, &mut buffer))),
        Err(error) => (Value::Null, Err(format!("Invalid JSON: {error}"))),
    };
    let mut out = match outcome {
        Ok(result) if !buffer.is_empty() => format!("{{\"id\":{id},\"binary\":{},\"result\":{result}}}", buffer.len()),
        Ok(result) => format!("{{\"id\":{id},\"result\":{result}}}"),
        Err(error) => { buffer.clear(); json!({ "id": id, "error": error }).to_string() }
    }.into_bytes();
    out.push(b'\n');
    out.extend_from_slice(&buffer);
    out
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
