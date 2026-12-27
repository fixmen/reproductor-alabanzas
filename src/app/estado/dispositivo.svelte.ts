interface EventoInstalar extends Event { prompt(): Promise<unknown> }

class Dispositivo {
  enLinea = $state(navigator.onLine);
  instalada = $state(
    matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true,
  );
  puedeInstalar = $state(false);
  espacio = $state<{ usado: number; total: number } | undefined>();
  permanente = $state<boolean | undefined>();
  readonly esIphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  #peticion: EventoInstalar | undefined;

  iniciar(): void {
    addEventListener('online', () => { this.enLinea = true; });
    addEventListener('offline', () => { this.enLinea = false; });
    addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.#peticion = e as EventoInstalar;
      this.puedeInstalar = true;
    });
    addEventListener('appinstalled', () => { this.instalada = true; this.puedeInstalar = false; });
    void this.medir();
  }
  async instalar(): Promise<void> {
    await this.#peticion?.prompt();
    this.#peticion = undefined;
    this.puedeInstalar = false;
  }
  async medir(): Promise<void> {
    try {
      const e = await navigator.storage.estimate();
      this.espacio = { usado: e.usage ?? 0, total: e.quota ?? 0 };
      this.permanente = await navigator.storage.persisted();
    } catch { /* el navegador no lo informa */ }
  }
}
export const dispositivo = new Dispositivo();
