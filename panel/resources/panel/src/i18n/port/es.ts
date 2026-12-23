/*
 * This port's words over the copied messages (PANEL.md, "Intended
 * differences"): the System page and the hints it shows speak of Node.js,
 * the app's options and this port, not of PHP, Laravel, .env or artisan.
 */
import type { PortMessages } from './types';

export default {
  'system.intro': 'Cómo está configurada esta instalación y si funciona bien, sin leer a mano el entorno ni la configuración. Solo lectura: nada en esta página cambia un ajuste.',
  'system.healthIntro': 'Comprobaciones de los almacenes, los ajustes y los cortafuegos perimetrales, que se ejecutan cada vez que se carga esta página, sin llamadas de red.',
  'system.healthNetworkIntro': 'Comprobaciones de los almacenes, los ajustes y los cortafuegos perimetrales: se pidió su lista a cada cortafuegos perimetral.',
  'system.envVar': 'Entorno:',
  'system.storageIntro': 'Los contadores de corta duración se guardan en el almacén de contadores; las reglas, el registro del cortafuegos y los ajustes, en la base de datos o, si no hay ninguna, en la memoria de este proceso. Vaciar el almacén de contadores solo reinicia los contadores: no se levanta ningún bloqueo.',
  'system.storage.settings.what': 'Lo que se cambió en la página Ajustes, por encima de los ajustes estáticos que da la aplicación.',
  'system.storage.hint.single_server': 'Está bien en un solo servidor con un solo proceso. Con varios procesos, o detrás de un balanceador de carga, cada uno cuenta por su cuenta, y las solicitudes repartidas entre los servidores quedan por debajo de los límites: usa un servidor de base de datos o una caché compartida.',
  'system.storage.custom': 'El almacén propio de la aplicación, dado en lugar del de Shieldon:',
  'mcp.notInstalledHint': 'El servidor MCP aún no está disponible en esta versión portada.',
  'logo.configured': 'Definido en las opciones del panel de la aplicación',
  'edge.unreadable': 'No se puede leer el estado de la sincronización. Ejecute "npx shieldon migrate".',
  'secret.hintConfig': 'Procede de la configuración estática que da la aplicación y no se guarda aquí. Un valor introducido aquí se guarda cifrado y no se vuelve a mostrar.',
  'system.storage.hint.uncached': 'Cada solicitud lee los ajustes guardados, sin copia en caché: funciona, a costa de una lectura por solicitud.',
  'system.row.node': 'Node.js',
  'system.state.rest_api.not_installed': 'Aún no disponible en esta versión portada',
  'system.state.mcp.not_installed': 'Aún no disponible en esta versión portada',
  'components.how.config': 'La cadena de inspección de la app define el orden y qué está activado; lo que guarde aquí lo sustituye etapa por etapa, y «Volver a la configuración» lo descarta. Los cambios se aplican desde la siguiente solicitud; un orden con errores se rechaza.',
  'components.fromConfig': 'El orden es el de la cadena de inspección de la app hasta que guarde uno aquí.',
  'components.resetConfirm': '¿Descartar el orden y los interruptores guardados aquí? La cadena de inspección de la app volverá a definirlos desde la siguiente solicitud.',
  'components.resetDone': 'La cadena de inspección vuelve a seguir la de la app desde la siguiente solicitud.',
  'probes.intro': 'Los grupos y sus patrones vienen incluidos con Shieldon; los ajustes estáticos de la app pueden sustituirlos (probes.catalogue) o ampliarlos (probes.extra). En las opciones de arriba puede desactivar grupos y añadir sus propios patrones y excepciones; un grupo que añada una versión posterior estará activado. Una ruta de su aplicación prevalece sobre un patrón, pero una aplicación de una sola página o una ruta comodín responde a cualquier ruta: indique como excepciones las rutas que realmente sirve.',
  'blocklist.keepBanNote': 'never_block pasa entonces a guardarse en la base de datos con la lista completa vigente, de modo que un cambio posterior en los ajustes estáticos de la app solo se aplica tras pulsar «Usar el valor de la configuración» en la página Firewalls perimetrales.',
  'ranges.manualList': '{edge} publica su lista en una dirección nueva cada semana: edítela abajo.',
} satisfies PortMessages;
