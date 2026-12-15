import { PointerEvent as RPointerEvent, useEffect, useRef, useState } from "react";
import { api, Domain, El, Suggestion, Zone } from "./api";

const clamp = (n: number, lo: number, hi: number) => Math.round(Math.min(Math.max(n, lo), Math.max(lo, hi)));
const validColor = (c: unknown) => typeof c === "string" && c !== "" && CSS.supports("color", c) ? c : undefined;

export default function BoardView({ boardId, domain }: { boardId: string; domain: Domain }) {
  const [zones, setZones] = useState<Zone[]>([]);
  const [selZone, setSelZone] = useState<string | null>(null);
  const [selEl, setSelEl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [newZone, setNewZone] = useState("");
  const [prompt, setPrompt] = useState("");
  const [sugg, setSugg] = useState<{ items: Suggestion[]; source: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const zonesRef = useRef(zones);
  zonesRef.current = zones;

  const guard = async (fn: () => Promise<unknown>) => {
    try { setError(""); await fn(); } catch (e) { setError((e as Error).message); }
  };
  useEffect(() => { guard(async () => setZones((await api.board(boardId)).zones)); }, [boardId]);

  const zone = zones.find((z) => z.id === selZone);
  const element = zones.flatMap((z) => z.elements).find((e) => e.id === selEl);
  const mapZone = (id: string, f: (z: Zone) => Zone) => setZones((zs) => zs.map((z) => (z.id === id ? f(z) : z)));
  const mapEl = (el: El) => mapZone(el.zoneId, (z) => ({ ...z, elements: z.elements.map((e) => (e.id === el.id ? el : e)) }));

  // ---- dragging (zones, elements, zone resize). Moves update local state; the drop saves once. ----
  function drag(e: RPointerEvent, kind: "zone" | "resize" | "el", zid: string, eid?: string) {
    e.preventDefault();
    e.stopPropagation();
    const z0 = zonesRef.current.find((z) => z.id === zid)!;
    const e0 = z0.elements.find((x) => x.id === eid);
    const sx = e.clientX, sy = e.clientY;
    let last: Record<string, number> | null = null;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (kind === "zone") {
        last = { x: Math.max(0, Math.round(z0.x + dx)), y: Math.max(0, Math.round(z0.y + dy)) };
        mapZone(zid, (z) => ({ ...z, ...last! }));
      } else if (kind === "resize") {
        const minW = Math.max(120, ...z0.elements.map((x) => x.x + x.w + 10));
        const minH = Math.max(80, ...z0.elements.map((x) => x.y + x.h + 10));
        last = { w: Math.round(Math.max(minW, z0.w + dx)), h: Math.round(Math.max(minH, z0.h + dy)) };
        mapZone(zid, (z) => ({ ...z, ...last! }));
      } else if (e0) {
        last = { x: clamp(e0.x + dx, 0, z0.w - e0.w), y: clamp(e0.y + dy, 0, z0.h - e0.h) };
        mapZone(zid, (z) => ({ ...z, elements: z.elements.map((x) => (x.id === eid ? { ...x, ...last! } : x)) }));
      }
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      if (last) guard(() => (kind === "el" ? api.patchElement(eid!, last as { x: number; y: number }) : api.patchZone(zid, last!)));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
  }

  // ---- actions ---------------------------------------------------------------------------------
  const addZone = () => guard(async () => {
    const bottom = Math.max(0, ...zones.map((z) => z.y + z.h + 28));
    const z = await api.createZone(boardId, { name: newZone, x: 40, y: bottom + 40 });
    setZones((zs) => [...zs, { ...z, elements: [] }]);
    setSelZone(z.id); setNewZone("");
  });
  const removeZone = (z: Zone) => guard(async () => {
    if (z.elements.length && !confirm(`Delete "${z.name}" and its ${z.elements.length} pieces?`)) return;
    await api.deleteZone(z.id);
    setZones((zs) => zs.filter((x) => x.id !== z.id)); setSelZone(null); setSelEl(null);
  });
  const addElement = (zoneId: string, type: string, label?: string, metadata?: object) => guard(async () => {
    const el = await api.createElement(zoneId, { type, label, metadata });
    mapZone(zoneId, (z) => ({ ...z, elements: [...z.elements, el] }));
    setSelEl(el.id);
  });
  const removeElement = (el: El) => guard(async () => {
    await api.deleteElement(el.id);
    mapZone(el.zoneId, (z) => ({ ...z, elements: z.elements.filter((x) => x.id !== el.id) })); setSelEl(null);
  });
  const saveMeta = (el: El, key: string, raw: string, kind: string) => guard(async () => {
    const metadata = { ...el.metadata };
    if (raw === "") delete metadata[key]; else metadata[key] = kind === "number" ? Number(raw) : raw;
    mapEl(await api.patchElement(el.id, { metadata }));
  });
  const ask = () => guard(async () => {
    setBusy(true);
    try { const r = await api.suggest(boardId, prompt); setSugg({ items: r.suggestions, source: r.source }); }
    finally { setBusy(false); }
  });
  const addSuggestion = async (s: Suggestion) => {
    const target = zones.find((z) => z.name === s.zoneName) ?? zones[0];
    if (target) await addElement(target.id, s.type, s.label, s.metadata);
  };

  const width = Math.max(900, ...zones.map((z) => z.x + z.w + 120));
  const height = Math.max(600, ...zones.map((z) => z.y + z.h + 160));

  return (
    <div className="layout">
      <div className="canvas" onPointerDown={() => { setSelZone(null); setSelEl(null); }}>
        <div className="canvas-inner" style={{ width, height }}>
          {zones.map((z) => (
            <section key={z.id} className={z.id === selZone ? "zone sel" : "zone"} style={{ left: z.x, top: z.y, width: z.w }}
              onPointerDown={(e) => { e.stopPropagation(); setSelZone(z.id); setSelEl(null); }}>
              <div className="zone-head" onPointerDown={(e) => { setSelZone(z.id); setSelEl(null); drag(e, "zone", z.id); }}>{z.name}</div>
              <div className="zone-body" style={{ height: z.h }}>
                {z.elements.map((el) => (
                  <div key={el.id} className={el.id === selEl ? "tile sel" : "tile"} style={{ left: el.x, top: el.y, width: el.w, height: el.h }}
                    onPointerDown={(e) => { setSelZone(z.id); setSelEl(el.id); drag(e, "el", z.id, el.id); }}>
                    <span className="swatch" style={{ background: validColor(el.metadata.color) }} />
                    <span className="tile-label">{el.label}</span>
                  </div>
                ))}
                <div className="resize" title="Resize zone" onPointerDown={(e) => drag(e, "resize", z.id)} />
              </div>
            </section>
          ))}
          {zones.length === 0 && <p className="empty">This board has no zones yet. Add one from the panel on the right.</p>}
        </div>
      </div>

      <aside className="panel">
        {error && <p className="error" role="alert">{error}</p>}

        {element ? (
          <div className="group">
            <h3>{element.type}</h3>
            <label>Label<input key={element.id + element.label} defaultValue={element.label}
              onBlur={(e) => e.target.value.trim() && e.target.value !== element.label && guard(async () => mapEl(await api.patchElement(element.id, { label: e.target.value.trim() })))} /></label>
            {domain.fields.map((f) => f.kind === "select" ? (
              <label key={element.id + f.key}>{f.label}
                <select defaultValue={String(element.metadata[f.key] ?? "")} onChange={(e) => saveMeta(element, f.key, e.target.value, f.kind)}>
                  <option value="">Not set</option>
                  {f.options?.map((o) => <option key={o}>{o}</option>)}
                </select>
              </label>
            ) : (
              <label key={element.id + f.key}>{f.label}
                <input type={f.kind === "number" ? "number" : "text"} min={0} defaultValue={String(element.metadata[f.key] ?? "")}
                  onBlur={(e) => String(element.metadata[f.key] ?? "") !== e.target.value && saveMeta(element, f.key, e.target.value, f.kind)} />
              </label>
            ))}
            <button className="link danger" onClick={() => removeElement(element)}>Delete piece</button>
          </div>
        ) : zone ? (
          <div className="group">
            <h3>{zone.name}</h3>
            <p className="muted">Add a piece to this zone:</p>
            <div className="chips">
              {domain.elementTypes.map((t) => <button key={t.type} onClick={() => addElement(zone.id, t.type)}>{t.label}</button>)}
            </div>
            <button className="link danger" onClick={() => removeZone(zone)}>Delete zone</button>
          </div>
        ) : (
          <div className="group"><p className="muted">Select a zone to add pieces, or a piece to edit its details. Drag headers to move zones and the corner handle to resize.</p></div>
        )}

        <form className="group" onSubmit={(e) => { e.preventDefault(); addZone(); }}>
          <h3>New zone</h3>
          <div className="row"><input placeholder="Zone name" value={newZone} onChange={(e) => setNewZone(e.target.value)} required /><button type="submit">Add zone</button></div>
        </form>

        <form className="group" onSubmit={(e) => { e.preventDefault(); ask(); }}>
          <h3>Suggest ideas</h3>
          <textarea rows={2} placeholder={domain.id === "outfit" ? "e.g. winter office look" : "e.g. cozy reading corner"} value={prompt} onChange={(e) => setPrompt(e.target.value)} required minLength={2} />
          <button className="primary" disabled={busy}>{busy ? "Thinking…" : "Get suggestions"}</button>
          {sugg && (
            <>
              <p className="muted">{sugg.source === "claude" ? "Suggested by Claude" : "Built-in suggestions (add an ANTHROPIC_API_KEY for AI ones)"}</p>
              <ul className="suggestions">
                {sugg.items.map((s, i) => (
                  <li key={i}><span><strong>{s.label}</strong><br /><span className="muted">{s.zoneName}</span></span>
                    <button type="button" onClick={() => addSuggestion(s)}>Add</button></li>
                ))}
              </ul>
              <button type="button" className="link" onClick={async () => { for (const s of sugg.items) await addSuggestion(s); setSugg(null); }}>Add all</button>
            </>
          )}
        </form>
      </aside>
    </div>
  );
}
