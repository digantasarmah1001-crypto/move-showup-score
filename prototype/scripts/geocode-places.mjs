// Looks up coordinates for neighbourhoods, suggested spots and demo plan places on OpenStreetMap
// (Nominatim, max 1 request a second per its usage policy) and writes src/lib/places-coords.json.
// Run: node scripts/geocode-places.mjs
import { writeFileSync } from "node:fs";

// key shown in the app -> what to search for
const QUERIES = {
  Barcelona: "Barcelona, Spain",
  Poblenou: "Poblenou, Barcelona", Barceloneta: "La Barceloneta, Barcelona", "Gràcia": "la Vila de Gràcia, Barcelona",
  "El Born": "El Born, Barcelona", Eixample: "l'Eixample, Barcelona", Sants: "Sants, Barcelona",
  "Bogatell beach, lifeguard tower": "Platja del Bogatell, Barcelona",
  "Rambla del Poblenou tables": "Rambla del Poblenou, Barcelona",
  "Parc del Centre del Poblenou": "Parc del Centre del Poblenou, Barcelona",
  "Barceloneta beach, Hotel W end": "Hotel W Barcelona",
  "Plaça de la Barceloneta": "Plaça de la Barceloneta, Barcelona",
  "Port Vell boardwalk": "Moll de la Fusta, Barcelona",
  "Plaça del Sol": "Plaça del Sol, Gràcia, Barcelona",
  "Bunkers del Carmel": "Bunkers del Carmel, Barcelona",
  "Plaça de la Virreina": "Plaça de la Virreina, Barcelona",
  "Passeig del Born": "Passeig del Born, Barcelona",
  "Parc de la Ciutadella gate": "Parc de la Ciutadella, Barcelona",
  "Santa Maria del Mar steps": "Basílica de Santa Maria del Mar, Barcelona",
  "Passeig de Sant Joan": "Passeig de Sant Joan, Barcelona",
  "Jardins de la Torre de les Aigües": "Jardins de la Torre de les Aigües, Barcelona",
  "Mercat de Sant Antoni": "Mercat de Sant Antoni, Barcelona",
  "Parc de l'Espanya Industrial": "Parc de l'Espanya Industrial, Barcelona",
  "Plaça de Sants": "Plaça de Sants, Barcelona",
  "Montjuïc cable car stop": "Telefèric de Montjuïc, Barcelona",
  "Bar Electricitat": "Bar Electricitat, Barceloneta, Barcelona",
};

const out = {};
for (const [key, q] of Object.entries(QUERIES)) {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&viewbox=2.05,41.47,2.25,41.32&bounded=1&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, { headers: { "User-Agent": "MOVE-student-prototype/0.1" } });
  const [hit] = await res.json();
  if (hit) { out[key] = [Number(Number(hit.lat).toFixed(5)), Number(Number(hit.lon).toFixed(5))]; console.log("✓", key, out[key], "·", hit.display_name.split(",").slice(0, 3).join(",")); }
  else console.log("✗ not found:", key);
  await new Promise((r) => setTimeout(r, 1100));
}
writeFileSync(new URL("../src/lib/places-coords.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
