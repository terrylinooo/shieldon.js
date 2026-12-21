# Drivers de CAPTCHA

[Toda a documentação](README.md)

Um visitante desafiado vê uma página com um CAPTCHA. Resolvê-lo suspende o
seu banimento temporário e reinicia as contagens dos filtros, para que a
próxima requisição passe. Passe ao middleware um driver como `captcha`,
com um `ResolveChallenge` como `resolve`.

## Escolhendo um driver {#choosing-a-driver}

| Driver                     | O que o visitante faz                                                                    | Terceiros   |
| -------------------------- | ---------------------------------------------------------------------------------------- | ----------- |
| `ImageCaptcha`             | Digita os caracteres de uma imagem.                                                      | Nenhum.     |
| `ProofOfWorkCaptcha`       | Nada: o navegador trabalha por um instante e envia o formulário sozinho.                 | Nenhum.     |
| `SliderCaptcha`            | Arrasta uma peça do quebra-cabeça até a lacuna de uma imagem (ou usa as teclas de seta). | Nenhum.     |
| `ReCaptcha`, `ReCaptchaV3` | Marca a caixa do Google ou nada (o v3 pontua em segundo plano).                          | Google.     |
| `Turnstile`                | Normalmente nada; a Cloudflare decide.                                                   | Cloudflare. |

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

- A imagem e o quebra-cabeça deslizante são desenhados sem nenhuma
  biblioteca de imagens: uma fonte bitmap e um codificador PNG sobre
  `node:zlib`. As imagens de fundo do quebra-cabeça deslizante precisam ser arquivos PNG não
  entrelaçados (cerca do dobro do tamanho do quebra-cabeça é suficiente), a
  menos que você passe um `codec`: um `SliderImageCodec` sobre a biblioteca
  de imagens que você já usa, que lê JPEG, GIF, WebP ou qualquer outro
  fundo como bytes RGBA e pode enviar a foto de volta como JPEG:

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

  Um fundo lido pelo codec é decodificado uma vez por processo e não é
  mantido em `cacheDirectory`.

- reCAPTCHA e Turnstile verificam por meio de `FetchFormPoster` sobre o
  `fetch` global, com um tempo limite e redirecionamentos recusados. Com
  `ReCaptchaV3`, um visitante com pontuação abaixo de `minScore` (0.5) não
  tem quebra-cabeça de fallback, portanto não dependa apenas dele para
  páginas que as pessoas precisam acessar.
- Cada envio de uma resposta de reCAPTCHA ou Turnstile custa uma
  requisição ao Google ou à Cloudflare. O limite de desafios do middleware
  (10 envios por minuto por cliente, por padrão) impede que um cliente
  inunde o provedor pelo caminho do desafio; não o desative com esses
  drivers. Se você responder ao formulário de desafio com seu próprio
  código em vez do middleware, coloque um limite de taxa na frente dele.
- Os scripts dos provedores precisam ser permitidos pela sua
  Content-Security-Policy; passe o nonce da página ao middleware como
  `nonce`.

## Tokens auto-hospedados {#self-hosted-tokens}

Os três drivers auto-hospedados não mantêm sessão: o formulário carrega um
token vinculado ao IP do visitante, válido para uma tentativa e gasto no
store de contadores, e assinado com o segredo que você lhes passa.
Em vários servidores, cada um precisa do mesmo segredo e do mesmo
store de contadores.

## Prova de trabalho {#proof-of-work}

A página publica o SHA-256 de um salt aleatório e um número secreto, e um
script no navegador testa números até encontrá-lo, enviando então o
formulário; o servidor verifica a resposta com um único hash. O script é
embutido inline na página; não há arquivo externo, cookie nem
rastreamento.

O que ela comprova é que o cliente executa JavaScript; queimar CPU não é o
objetivo. Um resolvedor por script paga alguns milissegundos por token, e
resolver suspende o desafio. O limite de desafios do middleware (10 envios
por minuto por cliente, por padrão; `challengeLimit` nas
[opções do middleware](middleware.md#options)) limita com que frequência
um scraper pode fazer isso; para mais do que isso, use a imagem, o
Turnstile ou o reCAPTCHA. `maxNumber` define a dificuldade (1.000 a
10.000.000); no padrão, 250.000, o pior caso é de cerca de 0,3 segundo em
um navegador desktop e de 1 a 3 segundos em um celular.

## Quebra-cabeça deslizante {#slider-puzzle}

Uma lacuna em formato de peça de quebra-cabeça é recortada de uma imagem,
e o visitante arrasta a peça até ela com o mouse, o dedo ou uma caneta, ou
a move com as teclas de seta e pressiona Enter. Sua vantagem sobre a
imagem é a usabilidade em telas sensíveis ao toque, nada mais: um script
que chuta às cegas passa em cerca de 5% das tentativas, a lacuna pode ser
encontrada por correspondência de modelo, e as verificações de arrasto são
feitas pelo navegador do visitante. O que segura um script é o **limite de
erros**: após `maxMisses` respostas erradas (3), um cliente aguarda até
`missWindow` segundos (600). Todos atrás de um mesmo endereço formam um
único cliente ali, então um visitante em um endereço compartilhado pode
ser bloqueado pelos erros de outro; `maxMisses: 0` desativa o limite.

O driver tem estilos próprios (`hasStyles(captcha)`); o middleware os
coloca no `<style>` da sua página. Uma cópia de cada fundo redimensionada
para o dobro do quebra-cabeça é mantida no processo e, com
`cacheDirectory`, em disco, legível apenas pelo seu dono.

## Traduções {#translations}

Os textos de cada driver são indexados por driver (`noscript`,
`image.label`, `pow.working`, `slider.hint`, ... veja `FormOptions`);
passe as traduções como `captchaTexts` do middleware, e o idioma como
`locale`.

## Seu próprio driver {#your-own-driver}

Implemente `CaptchaInterface`: `form(visitor, options)` retorna os campos
do formulário como HTML (com todos os valores escapados), e
`verify(visitor, input)` informa se os campos enviados o resolvem;
qualquer um dos dois pode ser assíncrono. Qualquer erro precisa ser uma
falha, nunca uma aprovação. Um driver cujo formulário precisa de estilos
também tem um método `styles()`.

## Veja também {#see-also}

- [O middleware](middleware.md#what-the-middleware-does): o formulário de desafio.
- [Como funciona](how-it-works.md#verdicts).
