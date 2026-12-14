// Neighbourhoods and suggested public meeting spots, with coordinates looked up once from
// OpenStreetMap (scripts/geocode-places.mjs writes places-coords.json).
import coords from "./places-coords.json";

export const AREAS = ["Poblenou", "Barceloneta", "Gràcia", "El Born", "Eixample", "Sants"];

// Suggested public meeting spots per neighbourhood (safer, and faster to fill in).
export const SPOTS: Record<string, string[]> = {
  Poblenou: ["Bogatell beach, lifeguard tower", "Rambla del Poblenou tables", "Parc del Centre del Poblenou"],
  Barceloneta: ["Barceloneta beach, Hotel W end", "Plaça de la Barceloneta", "Port Vell boardwalk"],
  "Gràcia": ["Plaça del Sol", "Bunkers del Carmel", "Plaça de la Virreina"],
  "El Born": ["Passeig del Born", "Parc de la Ciutadella gate", "Santa Maria del Mar steps"],
  Eixample: ["Passeig de Sant Joan", "Jardins de la Torre de les Aigües", "Mercat de Sant Antoni"],
  Sants: ["Parc de l'Espanya Industrial", "Plaça de Sants", "Montjuïc cable car stop"],
};

export type LatLng = [number, number];
const COORDS = coords as unknown as Record<string, LatLng>;

// Best known position for a place: the spot itself, else the neighbourhood's centre.
export function knownPosition(place: string, area: string): LatLng | undefined {
  return COORDS[place] ?? COORDS[area];
}

export const BARCELONA: LatLng = COORDS["Barcelona"];
