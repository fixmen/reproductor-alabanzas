import { readFileSync, readdirSync } from 'node:fs';
import { analizarMp3 } from '../../src/nucleo/mp3.ts';
import { test } from './vigilante.ts';
const T = readdirSync('web/public/tonos').map((f) => { const b = new Uint8Array(readFileSync(`web/public/tonos/${f}`)); const i = analizarMp3(b)!; return Buffer.from(b.subarray(i.inicio, i.fin)); });
const larga = Buffer.concat(T).toString('base64'); const corta = T[0]!.toString('base64');
const CASOS: Array<[string, string, string]> = [['archivo 4MB', larga, 'f'], ['memoria 4MB', larga, 'm'], ['archivo 0.4MB', corta, 'f'], ['partido 4MB', larga, 'p'], ['doble 4MB', larga, 'd']];
for (const [nombre, datos, tipo] of CASOS) for (let n = 0; n < 4; n++) test(`${nombre} ${n}`, async ({ page, sitio, browserName }) => {
  await page.goto(sitio.url);
  await page.evaluate(async ([s, t]) => {
    const u = Uint8Array.from(atob(s!), (c) => c.charCodeAt(0)); const d = await navigator.storage.getDirectory();
    const h = await d.getFileHandle('p', { create: true }); const w = await h.createWritable(); await w.write(u); await w.close(); const f = await h.getFile();
    const b = document.createElement('button'); b.id = 'x'; b.textContent = 'x'; b.style.cssText = 'position:fixed;top:0;left:0;z-index:99'; document.body.append(b);
    b.onclick = () => { const W = window as any; W.a?.pause(); W.r = undefined; const t0 = performance.now(); const a = (W.a = new Audio()); let err = ''; a.onerror = () => { err = `${Math.round(performance.now() - t0)} ms ${a.error?.code} ${a.error?.message}`; };
      const z = f.size; a.src = URL.createObjectURL(new Blob(t === 'm' ? [u] : t === 'p' ? [f.slice(0, 1000), f.slice(1000, z)] : t === 'd' ? [f.slice(0, z), f.slice(0, z)] : [f.slice(0, z)], { type: 'audio/mpeg' })); a.play().catch(() => {});
      const mira = () => { if (a.currentTime > 0.02) W.r = `${Math.round(performance.now() - t0)} ms, dura ${Math.round(a.duration)}`; else if (err || performance.now() - t0 > 8000) W.r = `NO ${err}`; else setTimeout(mira, 20); }; mira(); };
  }, [datos, tipo] as const);
  const rs = []; for (let k = 0; k < 4; k++) { await page.locator('#x').click(); await page.waitForFunction(() => (window as any).r !== undefined, null, { timeout: 12000 }); rs.push(await page.evaluate(() => (window as any).r)); }
  console.log(`MIDE ${browserName} ${nombre} ${n}: ${rs.join(' | ')}`);
});
