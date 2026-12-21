# Controladores CAPTCHA

[Toda la documentación](README.md)

Un visitante desafiado ve una página con un CAPTCHA. Resolverlo levanta su
bloqueo temporal y reinicia los contadores de los filtros, de modo que la
siguiente petición pasa. Pasa al middleware un controlador como `captcha`,
junto con un `ResolveChallenge` como `resolve`.

## Elegir un controlador {#choosing-a-driver}

| Controlador                | Qué hace el visitante                                                                  | Tercero     |
| -------------------------- | -------------------------------------------------------------------------------------- | ----------- |
| `ImageCaptcha`             | Escribe los caracteres de una imagen.                                                  | Ninguno.    |
| `ProofOfWorkCaptcha`       | Nada: el navegador trabaja un instante y envía el formulario por sí solo.              | Ninguno.    |
| `SliderCaptcha`            | Arrastra una pieza de puzle hasta el hueco de una imagen (o usa las teclas de flecha). | Ninguno.    |
| `ReCaptcha`, `ReCaptchaV3` | Marca la casilla de Google, o nada (v3 evalúa en segundo plano).                       | Google.     |
| `Turnstile`                | Normalmente nada; Cloudflare decide.                                                   | Cloudflare. |

```ts
import { FetchFormPoster, ImageCaptcha, ProofOfWorkCaptcha, SliderCaptcha, Turnstile } from 'shieldon';

const secret = process.env['SHIELDON_CAPTCHA_SECRET'] ?? ''; // at least 16 random bytes

const image = new ImageCaptcha(secret, counters, clock, { length: 6 });
const pow = new ProofOfWorkCaptcha(secret, counters, clock, { maxNumber: 250_000 });
const slider = await SliderCaptcha.create(secret, counters, clock, {
  backgrounds: ['/var/lib/myapp/puzzle.png'],
  cacheDirectory: '/var/cache/myapp/shieldon',
});
const turnstile = new Turnstile(
  new FetchFormPoster({ timeout: 5000 }),
  process.env['TURNSTILE_SITE_KEY'] ?? '',
  process.env['TURNSTILE_SECRET_KEY'] ?? '',
);
```

- La imagen y el rompecabezas deslizante se dibujan sin ninguna biblioteca
  de imágenes: una fuente de mapa de bits y un codificador PNG sobre
  `node:zlib`. Los fondos del deslizador deben ser archivos PNG no
  entrelazados (con aproximadamente el doble del tamaño del rompecabezas
  basta), salvo que pases un `codec`: un `SliderImageCodec` sobre la
  biblioteca de imágenes que ya uses, que lee JPEG, GIF, WebP o cualquier
  otro fondo como bytes RGBA y puede devolver la foto como JPEG:

  ```ts
  import sharp from 'sharp';
  import type { SliderImageCodec } from 'shieldon';

  const codec: SliderImageCodec = {
    decode: async (bytes) => {
      const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      return { width: info.width, height: info.height, data };
    },
    encode: async ({ width, height, data }) => ({
      type: 'image/jpeg',
      bytes: await sharp(data, { raw: { width, height, channels: 4 } })
        .jpeg({ quality: 70 })
        .toBuffer(),
    }),
  };

  const slider = await SliderCaptcha.create(secret, counters, clock, {
    backgrounds: ['/var/lib/myapp/puzzle.jpg'],
    codec,
  });
  ```

  Un fondo que lee el codec se decodifica una vez por proceso y no se
  guarda en `cacheDirectory`.

- reCAPTCHA y Turnstile verifican a través de `FetchFormPoster` sobre el
  `fetch` global, con un tiempo de espera y sin seguir redirecciones. Con
  `ReCaptchaV3`, un visitante con puntuación inferior a `minScore` (0,5) no
  tiene un rompecabezas alternativo, así que no confíes únicamente en él
  para páginas a las que la gente deba poder acceder.
- Cada envío de una respuesta de reCAPTCHA o Turnstile cuesta una petición
  a Google o a Cloudflare. El límite de desafíos del middleware (10 envíos
  por minuto y cliente por defecto) impide que un cliente inunde al
  proveedor a través de la ruta del desafío; no lo desactives con estos
  controladores. Si respondes al formulario del desafío con tu propio
  código en lugar del middleware, coloca delante un límite de tasa.
- Los scripts de los proveedores deben estar permitidos por tu
  Content-Security-Policy; pasa el nonce de la página al middleware como
  `nonce`.

## Tokens autoalojados {#self-hosted-tokens}

Los tres controladores autoalojados no guardan sesión: el formulario lleva
un token vinculado a la IP del visitante, válido para un único intento y
consumido en el almacén de contadores, y firmado con el secreto que les
proporcionas. En varios servidores, cada uno necesita el mismo secreto y
el mismo almacén de contadores.

## Prueba de trabajo {#proof-of-work}

La página publica el SHA-256 de una sal aleatoria y un número secreto, y un
script en el navegador prueba números hasta encontrarlo; después envía el
formulario y el servidor comprueba la respuesta con un solo hash. El script
va incrustado en la página; no hay archivo externo, cookie ni rastreo.

Lo que demuestra es que el cliente ejecuta JavaScript; consumir CPU no es
el objetivo. Un resolutor automatizado paga unos pocos milisegundos por
token, y resolverlo levanta el desafío. El límite de desafíos del
middleware (10 envíos por minuto y cliente por defecto; `challengeLimit` en
[las opciones del middleware](middleware.md#options)) limita la frecuencia
con la que un scraper puede hacerlo; para más protección, usa la imagen,
Turnstile o reCAPTCHA. `maxNumber` fija la dificultad (de 1.000 a
10.000.000); con el valor por defecto, 250.000, el peor caso ronda los 0,3
segundos en un navegador de escritorio y de 1 a 3 segundos en un teléfono.

## Rompecabezas deslizante {#slider-puzzle}

Se recorta un hueco con forma de pieza de puzle en una imagen, y el
visitante arrastra la pieza hasta él con el ratón, un dedo o un lápiz, o la
mueve con las teclas de flecha y pulsa Intro. Su ventaja frente a la imagen
es la usabilidad en pantallas táctiles, nada más: un script que adivina a
ciegas acierta en torno al 5 % de sus intentos, el hueco puede encontrarse
mediante coincidencia de plantillas y las comprobaciones del arrastre las
hace el navegador del visitante. Lo que frena a un script es el
**límite de fallos**: tras `maxMisses` respuestas incorrectas (3), un
cliente espera hasta `missWindow` segundos (600). Todos los que están
detrás de una misma dirección cuentan allí como un solo cliente, por lo que
un visitante en una dirección compartida puede quedar bloqueado por los
fallos de otro; `maxMisses: 0` desactiva el límite.

El controlador tiene estilos propios (`hasStyles(captcha)`); el middleware
los coloca en el `<style>` de su página. Se conserva en el proceso una
copia de cada fondo escalada al doble del rompecabezas y, con
`cacheDirectory`, también en disco, legible solo por su propietario.

## Traducciones {#translations}

Los textos de cada controlador tienen claves por controlador (`noscript`,
`image.label`, `pow.working`, `slider.hint`, ... consulta `FormOptions`);
pasa las traducciones como `captchaTexts` del middleware, y su idioma como
`locale`.

## Tu propio controlador {#your-own-driver}

Implementa `CaptchaInterface`: `form(visitor, options)` devuelve los campos
del formulario como HTML (con cada valor escapado) y `verify(visitor, input)`
indica si los campos enviados lo resuelven; cualquiera de los dos puede ser
asíncrono. Cualquier error debe contar como fallo, nunca como acierto. Un
controlador cuyo formulario necesite estilos tiene además un método
`styles()`.

## Consulta también {#see-also}

- [El middleware](middleware.md#what-the-middleware-does): el formulario del desafío.
- [Cómo funciona](how-it-works.md#verdicts).
