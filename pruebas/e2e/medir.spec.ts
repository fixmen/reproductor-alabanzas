import { readFileSync, readdirSync } from 'node:fs';
import { analizarMp3 } from '../../src/nucleo/mp3.ts';
import { test } from './vigilante.ts';
const b = new Uint8Array(readFileSync(`web/public/tonos/${readdirSync('web/public/tonos')[0]}`)); const i = analizarMp3(b)!; const limpio = Buffer.from(b.subarray(i.inicio, i.fin)).toString('base64');
test('medir', async ({ page, sitio, browserName }) => {
  await sitio.catalogo('1'); await page.goto(sitio.url);
  await page.evaluate(() => { const b = document.createElement('button'); b.id = 'x'; b.textContent = 'x'; b.style.cssText = 'position:fixed;top:0;left:0;z-index:99'; document.body.append(b); });
  for (const [nombre, expr] of Object.entries({ entero: 'f.slice(0,f.size)', entero2: 'f.slice(0,f.size)', entero3: 'f.slice(0,f.size)', file: 'f', menos1: 'f.slice(0,f.size-1)', dos: 'f.slice(0,f.size),f.slice(0,f.size)', partido: 'f.slice(0,1000),f.slice(1000,f.size)', desde417: 'f.slice(417,f.size)', entero4: 'f.slice(0,f.size)' })) {
    await page.evaluate(async ([s, e, n]) => {
      const u = Uint8Array.from(atob(s!), (c) => c.charCodeAt(0)); const d = await navigator.storage.getDirectory();
      const h = await d.getFileHandle(`p-${n}`, { create: true }); const w = await h.createWritable(); await w.write(u); await w.close(); const f = await h.getFile();
      document.getElementById('x')!.onclick = () => { const W = window as any; W.a?.pause(); W.r = undefined; const t0 = performance.now(); const a = (W.a = new Audio()); let err = ''; a.onerror = () => { err = `${a.error?.code} ${a.error?.message}`; };
        const partes = e === 'f' ? [f] : e!.split(/,(?=f)/).map((x) => { const m = /slice\((\d+),(.+)\)/.exec(x)!; const fin = m[2] === 'f.size' ? f.size : m[2] === 'f.size-1' ? f.size - 1 : Number(m[2]); return f.slice(Number(m[1]), fin); });
        a.src = URL.createObjectURL(new Blob(partes, { type: 'audio/mpeg' })); a.play().catch((x: unknown) => { err += String(x); });
        const mira = () => { if (a.currentTime > 0.02) W.r = `${Math.round(performance.now() - t0)} ms, dura ${a.duration}`; else if (err || performance.now() - t0 > 8000) W.r = `NO ${err}`; else setTimeout(mira, 20); }; mira(); };
    }, [limpio, expr, nombre] as const);
    await page.locator('#x').click(); await page.waitForFunction(() => (window as any).r !== undefined, null, { timeout: 12000 });
    console.log(`MIDE ${browserName} ${nombre}: ${await page.evaluate(() => (window as any).r)}`);
  }
});
