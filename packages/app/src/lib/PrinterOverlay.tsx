import { useEffect } from 'react';

export interface PrintJob { src: string; ratio: number; label: string; phase: 'feed' | 'sent' }

const CSS = `
@keyframes ppFade{0%{opacity:0}}
@keyframes ppBlink{50%{opacity:.25}}
@keyframes ppFeed{0%{transform:translateY(-100%)}15%{transform:translateY(-92%)}to{transform:translateY(0)}}
.pp-printer-overlay{z-index:60;background:color-mix(in srgb,Canvas 78%,transparent);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);color:CanvasText;place-content:center;justify-items:center;gap:.55rem;animation:.25s ease-out ppFade;display:grid;position:fixed;inset:0}
.pp-printer-overlay strong{margin-top:.4rem;font-size:1rem}
.pp-printer-overlay span{opacity:.65;font-size:.75rem}
.pp-printer-overlay button{border:1px solid #8886;background:Canvas;color:inherit;cursor:pointer;border-radius:.6rem;margin-top:.3rem;padding:.45rem 1.1rem;font-weight:700;min-height:44px}
.pp-printer{--w:min(20rem,78vw);width:var(--w);justify-items:center;display:grid;position:relative}
.pp-printer-tray{background:linear-gradient(#e9e5dc,#d8d3c8);border-radius:.4rem .4rem 0 0;width:70%;height:1.6rem;box-shadow:inset 0 -3px #0001}
.pp-printer-body{background:linear-gradient(#3a3833,#23221f);border-radius:.9rem;justify-content:space-between;align-items:center;width:100%;height:4.6rem;padding:0 1.1rem;display:flex;position:relative;box-shadow:0 1rem 2.2rem #0003}
.pp-printer-brand{letter-spacing:.12em;text-transform:uppercase;font-weight:700;color:#cfc9bd!important;font-size:.7rem!important}
.pp-printer-led{background:#5bd36b;border-radius:50%;width:.55rem;height:.55rem;animation:.5s steps(2,end) infinite ppBlink;box-shadow:0 0 .6rem #5bd36b}
.sent .pp-printer-led{animation:none}
.pp-printer-slot{z-index:2;background:#0b0b0a;border-radius:.3rem;width:84%;height:.45rem;margin-top:-1.35rem;position:relative}
.pp-printer-out{width:78%;aspect-ratio:var(--sheet-ratio,1.5);z-index:1;margin-top:-.1rem;position:relative;overflow:hidden}
.pp-printer-sheet{object-fit:fill;background:#fff;width:100%;height:100%;animation:1.8s cubic-bezier(.45,.05,.3,1) forwards ppFeed;display:block;transform:translateY(-100%);box-shadow:0 .5rem 1rem #0002}
.sent .pp-printer-sheet{animation:none;transform:none}
html[data-theme=dark] .pp-printer-tray{background:linear-gradient(#57534b,#46423b)}
html[data-theme=dark] .pp-printer-body{background:linear-gradient(#4a463f,#34312c)}
html[data-motion=reduce] .pp-printer-sheet{animation:none!important;transform:none!important}
`;

/** Printing animation for the Passport tool: full-screen blurred overlay, printer, sheet feeding out over 1.8 s. */
export function PrinterOverlay({ job, onClose }: { job: PrintJob; onClose: () => void }) {
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape' && job.phase === 'sent') onClose(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [job.phase, onClose]);
  return (
    <div className={`pp-printer-overlay ${job.phase}`} role="status" aria-live="polite" data-testid="printing" onClick={job.phase === 'sent' ? onClose : undefined}>
      <style>{CSS}</style>
      <div className="pp-printer" style={{ ['--sheet-ratio' as string]: String(job.ratio) }}>
        <div className="pp-printer-tray" />
        <div className="pp-printer-body"><span className="pp-printer-led" /><span className="pp-printer-brand">KStudio</span></div>
        <div className="pp-printer-slot" />
        <div className="pp-printer-out"><img className="pp-printer-sheet" src={job.src} alt={`Printing: ${job.label}`} /></div>
      </div>
      <strong>{job.phase === 'feed' ? 'Printing…' : 'Sent to the print dialog'}</strong>
      <span>{job.label}</span>
      <button type="button" onClick={onClose} style={{ visibility: job.phase === 'sent' ? 'visible' : 'hidden' }}>Close</button>
    </div>
  );
}
