import '@fontsource/alegreya-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-500.css';
import '@fontsource/alegreya-sans/latin-700.css';
import '@fontsource/alegreya-sans/latin-800.css';
import './estilo.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { copia } from './estado/copia.svelte.ts';
import { dispositivo } from './estado/dispositivo.svelte.ts';
import { navegacion } from './estado/navegacion.svelte.ts';

navegacion.iniciar();
dispositivo.iniciar();
mount(App, { target: document.getElementById('app')! });
if (import.meta.env.PROD) copia.iniciar();
