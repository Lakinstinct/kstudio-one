// Settings > Keys. One row per provider. A key is masked here, sealed with
// DPAPI on disk, and never written to a log or a crash report.
// Swap `invoke` for the app's bridge.
import { useEffect, useState } from "react";

type KeyView = { provider: string; label: string; present: boolean; mask: string; updated_at: string };

const ORDER = ["nvidia_nim", "openai", "gemini", "openrouter"];

const WHAT_IT_UNLOCKS: Record<string, string> = {
  nvidia_nim: "Cloud restore through NVIDIA NIM. Off by default.",
  openai: "Cloud assist with an OpenAI model.",
  gemini: "Cloud assist with a Gemini model.",
  openrouter: "Cloud assist through one OpenRouter key.",
};

export default function KeysPanel() {
  const [rows, setRows] = useState<KeyView[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);

  async function refresh() {
    setRows((await invoke("keys_list")) as KeyView[]);
  }
  useEffect(() => {
    refresh();
  }, []);

  async function save(provider: string) {
    const key = draft[provider] ?? "";
    if (!key) return;
    try {
      await invoke("keys_set", { provider, key });
      setDraft((d) => ({ ...d, [provider]: "" }));
      setMsg(`${provider} saved. Encrypted on this machine.`);
      refresh();
    } catch (e) {
      setMsg(String(e));
    }
  }

  async function remove(provider: string) {
    await invoke("keys_remove", { provider });
    setMsg(`${provider} removed. Local models are still the default.`);
    refresh();
  }

  return (
    <section className="keys">
      <header>
        <h2>Keys</h2>
        <p className="muted">
          Optional. With no key here everything still works: the local models are the default and
          nothing leaves this machine.
        </p>
      </header>

      {ORDER.map((id) => {
        const row = rows.find((r) => r.provider === id);
        return (
          <div className="keyrow" key={id}>
            <div className="keyrow-head">
              <strong>{row?.label ?? id}</strong>
              {row?.present ? (
                <span className="pill on">{row.mask}</span>
              ) : (
                <span className="pill">no key</span>
              )}
            </div>
            <p className="muted">{WHAT_IT_UNLOCKS[id]}</p>
            <div className="keyrow-body">
              <input
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder={row?.present ? "Replace key" : "Paste key"}
                value={draft[id] ?? ""}
                onChange={(e) => setDraft((d) => ({ ...d, [id]: e.target.value }))}
              />
              <button onClick={() => save(id)} disabled={!(draft[id] ?? "")}>
                Save
              </button>
              {row?.present && (
                <button className="ghost" onClick={() => remove(id)}>
                  Remove
                </button>
              )}
            </div>
            {row?.present && <small className="muted">Updated {row.updated_at}</small>}
          </div>
        );
      })}

      {msg && <p className="muted">{msg}</p>}
      <p className="muted">
        Keys are sealed with Windows DPAPI under your user account. They are never written to the
        application log, a crash report, or the build.
      </p>
    </section>
  );
}

declare function invoke(cmd: string, args?: Record<string, unknown>): Promise<unknown>;
