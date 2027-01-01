import { readFileSync, readdirSync } from 'node:fs';
import { analizarMp3 } from '../../src/nucleo/mp3.ts';
import { test } from './vigilante.ts';
const T = readdirSync('web/public/tonos').map((f) => { const b = new Uint8Array(readFileSync(`web/public/tonos/${f}`)); const i = analizarMp3(b)!; return Buffer.from(b.subarray(i.inicio, i.fin)); });
test('medir', async ({ page, sitio, browserName }) => {
  test.setTimeout(300_000);
  await sitio.catalogo('1'); await page.goto(sitio.url);
  await page.getByRole('button', { name: 'Buscar' }).first().click().catch(() => {});
  const larga = Buffer.concat(T).toString('base64'); // 3.8 MB, 4 min
  await page.evaluate(() => { const b = document.createElement('button'); b.id = 'x'; b.textContent = 'x'; b.style.cssText = 'position:fixed;top:0;left:0;z-index:99'; document.body.append(b); });
  await page.evaluate(async (s) => {
    const u = Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    const d = await navigator.storage.getDirectory(); const h = await d.getFileHandle('prueba', { create: true });
    (window as any).u = u; try { const w = await h.createWritable(); await w.write(u); await w.close(); (window as any).f = await h.getFile(); } catch (e) { console.log('sin createWritable', String(e)); (window as any).f = new File([u], 'x'); }
  }, larga);
  for (const n of [1, 3, 10, 30, 100, 180, 1000]) for (const tipo of ['archivo', 'memoria']) {
    await page.evaluate(([k, t]) => { document.getElementById('x')!.onclick = () => {
      const w = window as any; w.a?.pause(); const a = (w.a = new Audio()); const t0 = performance.now(); w.r = undefined; w.ev = [];
      for (const e of ['loadedmetadata', 'canplay', 'waiting', 'stalled', 'suspend', 'playing', 'error', 'durationchange']) a.addEventListener(e, () => w.ev.push(`${e}:${Math.round(performance.now() - t0)}${e === 'durationchange' ? `=${Math.round(a.duration)}` : ''}`));
      const base = t === 'archivo' ? w.f : new Blob([w.u]);
      a.src = URL.createObjectURL(new Blob(Array.from({ length: k as number }, () => base.slice(0, base.size)), { type: 'audio/mpeg' }));
      a.play().catch((e: unknown) => w.ev.push(String(e)));
      const mira = () => { if (a.currentTime > 0.02) w.r = Math.round(performance.now() - t0); else if (performance.now() - t0 < 15000) setTimeout(mira, 20); else w.r = -1; }; mira();
    }; }, [n, tipo] as const);
    await page.locator('#x').click();
    await page.waitForFunction(() => (window as any).r !== undefined, null, { timeout: 20000 });
    console.log(`MIDE ${browserName} ${tipo} x${n} (${(n * 3.8).toFixed(0)} MB): ${await page.evaluate(() => `${(window as any).r} ms  ${(window as any).ev.join(' ')}`)}`);
  }
});
