const MIN = 60_000;

export function clock(ms: number) {
  return new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

// "in 1 h 50 min", "started 5 min ago"
export function relative(target: number, now: number) {
  const diff = Math.round((target - now) / MIN);
  const fmt = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`);
  if (diff > 0) return `in ${fmt(diff)}`;
  if (diff === 0) return "now";
  return `started ${fmt(-diff)} ago`;
}

export const CATEGORY_ICON: Record<string, string> = { Sport: "🏓", Drinks: "🍷", Walk: "🌅", Food: "🥘", Culture: "🎨" };
