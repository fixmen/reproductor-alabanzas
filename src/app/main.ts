import '@fontsource/alegreya-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-500.css';
import '@fontsource/alegreya-sans/latin-700.css';
import '@fontsource/alegreya-sans/latin-800.css';
import './estilo.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { biblioteca } from './estado/biblioteca.svelte.ts';
import { copia } from './estado/copia.svelte.ts';
import { descargas } from './estado/descargas.svelte.ts';
import { dispositivo } from './estado/dispositivo.svelte.ts';
import { navegacion } from './estado/navegacion.svelte.ts';
import { reproductor } from './estado/reproductor.svelte.ts';

navegacion.iniciar();
dispositivo.iniciar();
reproductor.iniciar();
descargas.alLlegar = (id) => void reproductor.alLlegar(id);
descargas.alNoLlegar = (id, motivo) => reproductor.noLlega(id, motivo);
void biblioteca.iniciar().then(async () => {
  await reproductor.restaurar();
  await descargas.iniciar();
});
mount(App, { target: document.getElementById('app')! });
if (import.meta.env.PROD) copia.iniciar();
