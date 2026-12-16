import { CREDITS } from "@/lib/photos";

// Attribution for every photo used in the prototype (CC BY / CC BY-SA require credit).
export default function Credits() {
  return (
    <div className="stack">
      <h1>Photo credits</h1>
      <p className="muted small">Real photos from Wikimedia Commons, Flickr and rawpixel, used under their free licences and cropped to fit. Thank you to the photographers.</p>
      <div className="card stack-sm">
        {Object.entries(CREDITS).map(([key, c]) => (
          <a key={key} href={c.source} target="_blank" rel="noreferrer" className="row-between small" style={{ borderBottom: "1px solid var(--border)", paddingBottom: 8 }}>
            <span><b>{key.replace("cat-", "")}</b> · {c.author}</span><span className="muted">{c.license} ↗</span>
          </a>
        ))}
      </div>
    </div>
  );
}
