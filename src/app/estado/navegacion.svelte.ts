import { tick } from 'svelte';
import { buscarRuta, normalizar } from '../rutas.ts';

class Navegacion {
  camino = $state(normalizar(location.pathname));
  /** Vista dentro de una pantalla: /biblioteca?ver=favoritas */
  ver = $state(new URLSearchParams(location.search).get('ver') ?? '');
  ruta = $derived(buscarRuta(this.camino));

  iniciar(): void {
    history.scrollRestoration = 'manual';
    addEventListener('popstate', (e) => {
      this.camino = normalizar(location.pathname);
      this.ver = new URLSearchParams(location.search).get('ver') ?? '';
      const y = (e.state as { y?: number } | null)?.y ?? 0;
      void tick().then(() => scrollTo(0, y));
    });
    // Un solo oyente para todos los enlaces internos; los demás siguen su curso normal.
    document.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element).closest?.('a');
      if (!a || a.target || a.origin !== location.origin || a.hash || !buscarRuta(a.pathname)) return;
      e.preventDefault();
      this.ir(a.pathname, new URLSearchParams(a.search).get('ver') ?? '');
    });
  }

  ir(destino: string, ver = ''): void {
    const camino = normalizar(destino);
    if (camino === this.camino && ver === this.ver) { scrollTo({ top: 0 }); return; }
    history.replaceState({ y: scrollY }, '');
    history.pushState({ y: 0 }, '', ver ? `${camino}?ver=${encodeURIComponent(ver)}` : camino);
    this.camino = camino;
    this.ver = ver;
    void tick().then(() => {
      scrollTo(0, 0);
      // Quien usa lector de pantalla oye el título de la pantalla nueva.
      document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
    });
  }
}
export const navegacion = new Navegacion();
