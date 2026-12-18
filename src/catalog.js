// Shared by desktop and CLI. Search is broad, automatic selection is exact.
export const normalize = text => String(text || "").normalize("NFKD")
  .replace(/\p{M}/gu, "").toLowerCase().replace(/×/g, "x").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function search(rows, text = "", detail = "") {
  const words = normalize(text).split(" ");
  return rows.filter(row => {
    const haystack = normalize([row.name, row.category, row.library, row.detail].join(" "));
    return (!detail || row.detail === detail) && words.every(word => haystack.includes(word));
  });
}

export function preferred(rows, species, detail = "") {
  const labels = [species?.scientificName, species?.name].map(normalize).filter(Boolean);
  const rank = row => labels.indexOf(normalize(row.name)) * 16 +
    (row.library === "PlantCatalog" ? 0 : 4) + ["HD", "", "LD", "RT"].indexOf(row.detail);
  return rows.filter(row => labels.includes(normalize(row.name)) && (!detail || row.detail === detail))
    .sort((a,b) => rank(a) - rank(b) || a.id.localeCompare(b.id))[0];
}
