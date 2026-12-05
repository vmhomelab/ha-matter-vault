// Styles for the Matter Vault panel. Uses Home Assistant theme variables (light + dark).

export const styles = `
:host {
  display: block; min-height: 100vh; background: var(--primary-background-color);
  color: var(--primary-text-color); font-family: var(--paper-font-body1_-_font-family, Roboto, sans-serif);
  --mv-radius: var(--ha-card-border-radius, 12px);
  --mv-card: var(--card-background-color, #fff);
  --mv-muted: var(--secondary-text-color);
  --mv-border: var(--divider-color, #e0e0e0);
  --mv-accent: var(--primary-color);
}
* { box-sizing: border-box; }
.toolbar-top {
  position: sticky; top: 0; z-index: 2; display: flex; align-items: center; gap: 8px;
  height: var(--header-height, 56px); padding: 0 12px;
  background: var(--app-header-background-color, var(--primary-color));
  color: var(--app-header-text-color, #fff);
  border-bottom: var(--app-header-border-bottom, none);
}
.toolbar-top .title { flex: 1; font-size: 20px; font-weight: 400; margin-left: 4px; }
.icon-btn {
  background: none; border: none; color: inherit; cursor: pointer; border-radius: 50%;
  width: 40px; height: 40px; display: inline-flex; align-items: center; justify-content: center;
}
.icon-btn:hover { background: rgba(127, 127, 127, 0.15); }
.content { max-width: 1280px; margin: 0 auto; padding: 16px; }
.stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 16px; }
.stat { background: var(--mv-card); border-radius: var(--mv-radius); padding: 14px 16px;
  box-shadow: var(--ha-card-box-shadow, 0 1px 3px rgba(0,0,0,.12)); }
.stat .n { font-size: 26px; font-weight: 500; }
.stat .l { color: var(--mv-muted); font-size: 13px; }
.stat.ok .n { color: var(--success-color, #43a047); }
.stat.warn .n { color: var(--warning-color, #ffa000); }
.filters { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 16px; }
.search { flex: 1; min-width: 220px; display: flex; align-items: center; gap: 8px; padding: 8px 14px;
  background: var(--mv-card); border: 1px solid var(--mv-border); border-radius: 24px; }
.search input { flex: 1; border: none; outline: none; background: none; color: inherit; font: inherit; }
.chip { padding: 6px 12px; border-radius: 16px; border: 1px solid var(--mv-border); cursor: pointer;
  background: var(--mv-card); color: inherit; font: inherit; font-size: 13px; }
.chip.on { border-color: var(--mv-accent); color: var(--mv-accent);
  background: color-mix(in srgb, var(--mv-accent) 12%, transparent); }
select, input[type="text"], textarea {
  font: inherit; color: var(--primary-text-color); background: var(--mv-card);
  border: 1px solid var(--mv-border); border-radius: 8px; padding: 9px 10px; width: 100%;
}
.filters select { width: auto; border-radius: 16px; padding: 6px 10px; font-size: 13px; }
.search input[type="text"] { border: none; border-radius: 0; padding: 0; background: none; }
a { color: var(--primary-color); }
button.btn { display: inline-flex; align-items: center; gap: 6px; border: none; border-radius: 20px;
  padding: 9px 16px; font: inherit; font-weight: 500; cursor: pointer;
  background: var(--mv-accent); color: var(--text-primary-color, #fff); }
button.btn.outline { background: none; color: var(--mv-accent); border: 1px solid var(--mv-accent); }
button.btn.flat { background: none; color: var(--mv-accent); }
button.btn.danger { background: none; color: var(--error-color, #db4437); }
button.btn:disabled { opacity: .5; cursor: default; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px; }
.card { background: var(--mv-card); border-radius: var(--mv-radius); display: flex; flex-direction: column;
  box-shadow: var(--ha-card-box-shadow, 0 1px 3px rgba(0,0,0,.12));
  border: var(--ha-card-border-width, 0) solid var(--ha-card-border-color, transparent); }
.card-h { display: flex; gap: 12px; align-items: center; padding: 14px 16px 4px; }
.card-h .ic { width: 40px; height: 40px; border-radius: 50%; display: flex; align-items: center;
  justify-content: center; color: var(--mv-accent);
  background: color-mix(in srgb, var(--mv-accent) 12%, transparent); flex-shrink: 0; }
.card-h .t { font-weight: 500; font-size: 15px; }
.card-h .s { color: var(--mv-muted); font-size: 12px; }
.card-b { display: flex; gap: 14px; align-items: center; padding: 10px 16px; }
.qr { width: 108px; height: 108px; border-radius: 8px; background: #fff; border: 1px solid var(--mv-border);
  cursor: zoom-in; flex-shrink: 0; image-rendering: pixelated; transition: filter .15s; }
.qr.masked { filter: blur(5px); }
.qr-none { width: 108px; height: 108px; border-radius: 8px; border: 1px dashed var(--mv-border);
  display: flex; align-items: center; justify-content: center; text-align: center; font-size: 12px;
  color: var(--mv-muted); flex-shrink: 0; }
.lbl { font-size: 11px; color: var(--mv-muted); text-transform: uppercase; letter-spacing: .5px; }
.code { font-family: var(--code-font-family, ui-monospace, monospace); font-size: 18px;
  letter-spacing: 1px; margin: 2px 0 8px; word-break: break-all; }
.code.masked { color: var(--mv-muted); }
.badges { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 16px 10px; }
.badge { font-size: 11px; padding: 3px 8px; border-radius: 10px;
  background: color-mix(in srgb, var(--mv-muted) 15%, transparent); }
.badge.ok { color: var(--success-color, #2e7d32); background: color-mix(in srgb, var(--success-color, #43a047) 15%, transparent); }
.badge.warn { color: var(--warning-color, #b26a00); background: color-mix(in srgb, var(--warning-color, #ffa000) 15%, transparent); }
.card-a { margin-top: auto; border-top: 1px solid var(--mv-border); display: flex; justify-content: flex-end; padding: 2px 6px; }
.card-a .icon-btn { color: var(--mv-muted); }
.empty { text-align: center; padding: 48px 16px; color: var(--mv-muted); }
.empty h2 { color: var(--primary-text-color); font-weight: 400; }
.empty p { max-width: 520px; margin: 8px auto 20px; }
dialog { border: none; border-radius: 24px; padding: 0; width: 560px; max-width: 94vw; max-height: 92vh;
  background: var(--mv-card); color: var(--primary-text-color); box-shadow: 0 10px 40px rgba(0,0,0,.35); }
dialog::backdrop { background: rgba(0, 0, 0, 0.45); }
.dlg-h { display: flex; align-items: center; gap: 8px; padding: 18px 16px 4px 24px; font-size: 20px; }
.dlg-h .grow { flex: 1; }
.dlg-b { padding: 8px 24px 12px; }
.dlg-a { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; padding: 8px 16px 16px; }
.dlg-a .spacer { flex: 1; }
.field { margin: 12px 0; }
.field label { display: block; font-size: 12px; color: var(--mv-muted); margin-bottom: 4px; }
.row { display: flex; gap: 12px; } .row > * { flex: 1; min-width: 0; }
.methods { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 4px 0 12px; }
.method { border: 1px solid var(--mv-border); border-radius: 12px; padding: 12px 6px; text-align: center;
  cursor: pointer; background: none; color: inherit; font: inherit; font-size: 13px; }
.method ha-icon { display: block; margin: 0 auto 4px; }
.method.on { border-color: var(--mv-accent); color: var(--mv-accent);
  background: color-mix(in srgb, var(--mv-accent) 8%, transparent); }
.camera { position: relative; border-radius: 12px; overflow: hidden; background: #263238; aspect-ratio: 4/3; }
.camera video { width: 100%; height: 100%; object-fit: cover; display: block; }
.camera .frame { position: absolute; inset: 18% 25%; border: 3px solid #4fc3f7; border-radius: 12px; }
.camera .hint { position: absolute; bottom: 8px; left: 0; right: 0; text-align: center; color: #fff;
  font-size: 13px; text-shadow: 0 1px 3px #000; }
.alert { padding: 10px 14px; border-radius: 8px; font-size: 13px; margin: 10px 0; }
.alert.ok { background: color-mix(in srgb, var(--success-color, #43a047) 15%, transparent); }
.alert.err { background: color-mix(in srgb, var(--error-color, #db4437) 15%, transparent); }
.alert.info { background: color-mix(in srgb, var(--info-color, #039be5) 15%, transparent); }
.preview { display: flex; gap: 14px; align-items: center; }
.preview img { width: 96px; height: 96px; background: #fff; border-radius: 8px; image-rendering: pixelated; }
.kv { display: grid; grid-template-columns: 160px 1fr; gap: 6px 12px; font-size: 13px; margin: 10px 0; }
.kv .k { color: var(--mv-muted); }
.kv code { word-break: break-all; }
.big-qr { display: block; margin: 4px auto 8px; width: 240px; max-width: 70vw; aspect-ratio: 1;
  background: #fff; border-radius: 12px; image-rendering: pixelated; }
.big-code { text-align: center; font-family: var(--code-font-family, ui-monospace, monospace);
  font-size: 28px; letter-spacing: 2px; margin: 0; word-break: break-all; }
.center { text-align: center; } .muted { color: var(--mv-muted); font-size: 13px; }
.check { display: flex; align-items: center; gap: 8px; margin: 8px 0; }
.check input { width: auto; }
.check.toggle { align-items: flex-start; margin: 14px 0; } .check.toggle input { margin-top: 3px; }
.dlg-b h3 { font-size: 15px; margin: 18px 0 4px; } .dlg-b h3:first-child { margin-top: 0; }
.row-btns { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0 4px; }
.alert ul { margin: 4px 0 0; padding-left: 18px; }
pre.yaml { background: var(--secondary-background-color, #f5f5f5); border-radius: 8px; padding: 10px 12px;
  font-size: 12px; overflow-x: auto; margin: 6px 0; user-select: all; }
@media (max-width: 870px) {
  .stats { grid-template-columns: 1fr 1fr; }
  .kv { grid-template-columns: 1fr; gap: 0 0; } .kv .k { margin-top: 6px; }
  .row { flex-direction: column; gap: 0; }
}
`;
