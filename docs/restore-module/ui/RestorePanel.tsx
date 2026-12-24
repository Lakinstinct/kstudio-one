// Restore panel — one action, a visible ladder, and the numbers the run produced.
// Swap the two calls marked `// bridge` for the app's own invoke wrapper.
import { useState } from "react";

type Stage = {
  stage: string;
  model: string;
  seconds: number;
  tiles: number;
  faces: number;
  peak_vram_mb: number | null;
  vram_method: string;
  why: string;
};

type Outcome = { out_path: string; width: number; height: number; stages: Stage[]; provider: string };

const FACES = [
  { id: "gfpgan_1.4", label: "GFPGAN v1.4", note: "Default. Apache-2.0." },
  { id: "codeformer", label: "CodeFormer", note: "Harder faces. Non-commercial." },
  { id: "restoreformer_pp", label: "RestoreFormer++", note: "Lighter. Non-commercial." },
];

export default function RestorePanel({ photo }: { photo: string }) {
  const [face, setFace] = useState("gfpgan_1.4");
  const [tile, setTile] = useState(512);
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<Outcome | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      // bridge
      const res = (await invoke("restore_photo", {
        path: photo,
        out: photo.replace(/(\.[^.]+)$/, "-restored.png"),
        opts: { tile, overlap: Math.round(tile / 8), face_model: face, picture_model: null, budget_mb: 4096, fidelity: 0.7 },
      })) as Outcome;
      setOut(res);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="restore">
      <header>
        <h2>Restore</h2>
        <p className="muted">Upscales the picture, then repairs the faces. Runs on this machine.</p>
      </header>

      <label>
        Face engine
        <select value={face} onChange={(e) => setFace(e.target.value)}>
          {FACES.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label} — {f.note}
            </option>
          ))}
        </select>
      </label>

      <label>
        Tile size
        <input
          type="range"
          min={128}
          max={1024}
          step={64}
          value={tile}
          onChange={(e) => setTile(Number(e.target.value))}
        />
        <span className="mono">{tile} px</span>
        <small className="muted">Smaller tile, less memory. 256 for a 2 GB card, 512 for 4 GB.</small>
      </label>

      <button onClick={run} disabled={busy || !photo}>
        {busy ? "Restoring…" : "Restore"}
      </button>

      {error && <p className="error">{error}</p>}

      {out && (
        <div className="report">
          <p>
            Saved <span className="mono">{out.out_path}</span> at {out.width}×{out.height}, on{" "}
            <strong>{out.provider}</strong>.
          </p>
          <table>
            <thead>
              <tr>
                <th>Stage</th>
                <th>Model</th>
                <th>Time</th>
                <th>Tiles</th>
                <th>Faces</th>
                <th>Peak memory</th>
              </tr>
            </thead>
            <tbody>
              {out.stages.map((s) => (
                <tr key={s.stage}>
                  <td>{s.stage}</td>
                  <td className="mono">{s.model}</td>
                  <td>{s.seconds.toFixed(1)}s</td>
                  <td>{s.tiles || "—"}</td>
                  <td>{s.faces || "—"}</td>
                  <td>
                    {s.peak_vram_mb === null ? "not measured" : `${Math.round(s.peak_vram_mb)} MB`}
                    <small className="muted"> {s.vram_method}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted">
            Why these models: {out.stages.map((s) => s.why).join(" ")}
          </p>
        </div>
      )}
    </section>
  );
}

// Provided by the host app.
declare function invoke(cmd: string, args?: Record<string, unknown>): Promise<unknown>;
