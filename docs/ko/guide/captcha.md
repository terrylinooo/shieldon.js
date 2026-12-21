# CAPTCHA 드라이버

[전체 문서](README.md)

챌린지를 받은 방문자에게는 CAPTCHA 페이지가 표시됩니다. 이를 풀면 임시 차단이 해제되고 필터 카운트가 초기화되어 다음 요청이 정상적으로 통과합니다. 미들웨어에 드라이버를 `captcha`로, `ResolveChallenge`를 `resolve`로 전달하세요.

## 드라이버 선택하기 {#choosing-a-driver}

| 드라이버                   | 방문자가 수행하는 작업                                                              | 서드파티 의존성 |
| -------------------------- | ----------------------------------------------------------------------------------- | --------------- |
| `ImageCaptcha`             | 이미지 속 문자를 입력합니다.                                                        | 없음.           |
| `ProofOfWorkCaptcha`       | 없음: 브라우저가 잠시 연산을 수행한 뒤 폼을 자동으로 제출합니다.                    | 없음.           |
| `SliderCaptcha`            | 그림의 빈칸으로 퍼즐 조각을 드래그합니다(또는 방향키 사용).                         | 없음.           |
| `ReCaptcha`, `ReCaptchaV3` | Google 체크박스를 클릭하거나 아무것도 하지 않습니다(v3는 백그라운드에서 점수 산정). | Google.         |
| `Turnstile`                | 보통 아무것도 하지 않으며 Cloudflare가 판별합니다.                                  | Cloudflare.     |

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

- 이미지와 슬라이더 퍼즐은 이미지 라이브러리 없이 그려집니다. 비트맵 폰트와 `node:zlib` 기반의 PNG 인코더를 사용합니다. 슬라이더 배경은 인터레이스되지 않은 PNG 파일이어야 합니다(퍼즐 크기의 약 두 배면 충분합니다). 단, `codec`을 전달하면 이 제약이 없습니다. `codec`은 이미 사용 중인 이미지 라이브러리 위에 구현한 `SliderImageCodec`으로, JPEG, GIF, WebP 등 어떤 배경이든 RGBA 바이트로 읽어 들이고 사진을 JPEG로 돌려보낼 수도 있습니다:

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

  코덱이 읽는 배경은 프로세스당 한 번만 디코딩되며 `cacheDirectory`에는 보관되지 않습니다.

- reCAPTCHA와 Turnstile은 전역 `fetch` 기반의 `FetchFormPoster`로 검증하며, 타임아웃이 적용되고 리디렉션은 거부됩니다. `ReCaptchaV3`에서는 점수가 `minScore`(0.5) 미만인 방문자에게 대체 퍼즐이 제공되지 않으므로, 사람이 반드시 접근해야 하는 페이지에는 이것만 단독으로 의존하지 마세요.
- reCAPTCHA 또는 Turnstile 답안을 한 번 제출할 때마다 Google 또는 Cloudflare로 요청이 한 번 발생합니다. 미들웨어의 챌린지 제한(기본값: 클라이언트당 분당 10회 제출)은 클라이언트가 챌린지 경로를 통해 공급자에 과도한 요청을 보내는 것을 막아 주므로, 이 드라이버들을 사용할 때는 끄지 마세요. 미들웨어 대신 직접 작성한 코드로 챌린지 폼을 처리한다면 그 앞에 속도 제한을 두세요.
- 공급자의 스크립트는 Content-Security-Policy에서 허용되어야 합니다. 페이지의 nonce를 미들웨어에 `nonce`로 전달하세요.

## 자체 호스팅 토큰 {#self-hosted-tokens}

세 가지 자체 호스팅 드라이버는 세션을 사용하지 않습니다. 대신 폼에 방문자의 IP에 바인딩된 토큰이 포함되며, 이 토큰은 1회 시도에만 유효하고 카운터 저장소에서 소모되며, 드라이버에 전달한 시크릿으로 서명됩니다. 여러 서버에서 운영할 때는 모든 서버가 동일한 시크릿과 동일한 카운터 저장소를 사용해야 합니다.

## 작업 증명 {#proof-of-work}

페이지는 무작위 솔트(salt)와 비밀 숫자의 SHA-256 해시를 공개하고, 브라우저의 스크립트가 그 숫자를 찾을 때까지 대입한 뒤 폼을 제출하면 서버가 해시 한 번으로 정답을 확인합니다. 스크립트는 페이지 내부에 인라인으로 삽입되며, 외부 파일이나 쿠키, 추적은 전혀 없습니다.

이 방식이 증명하는 것은 클라이언트가 JavaScript를 실행한다는 점이며, CPU를 소모시키는 것이 목적이 아닙니다. 자동화된 풀이 스크립트는 토큰당 몇 밀리초만 쓰면 되고, 한 번 풀면 챌린지가 해제됩니다. 미들웨어의 챌린지 제한(기본값: 클라이언트당 분당 10회 제출, [미들웨어 옵션](middleware.md#options)의 `challengeLimit`)이 스크래퍼가 이를 반복할 수 있는 빈도를 제한합니다. 그 이상의 방어가 필요하다면 이미지, Turnstile 또는 reCAPTCHA를 사용하세요. `maxNumber`는 난이도(1,000~10,000,000)를 정합니다. 기본값 250,000 기준 최악의 경우 데스크톱 브라우저에서 약 0.3초, 스마트폰에서 1~3초가 걸립니다.

## 슬라이더 퍼즐 {#slider-puzzle}

그림에서 직소 퍼즐 모양의 빈칸을 잘라내면, 방문자는 마우스·손가락·펜으로 조각을 빈칸까지 드래그하거나 방향키로 옮긴 뒤 Enter를 누릅니다. 이미지 CAPTCHA 대비 장점은 터치스크린에서의 사용성뿐이며 그 이상은 아닙니다. 무작위로 추측하는 스크립트도 시도의 약 5%는 통과하고, 빈칸은 템플릿 매칭으로 찾아낼 수 있으며, 드래그 검사는 방문자의 브라우저에서 이루어집니다. 스크립트를 억제하는 것은 **오답 횟수 제한**(miss limit)입니다. `maxMisses`회(3회) 오답을 낸 클라이언트는 최대 `missWindow`초(600초) 동안 기다려야 합니다. 여기서는 하나의 주소 뒤에 있는 모든 사용자가 하나의 클라이언트로 취급되므로, 공유 주소를 쓰는 방문자는 다른 사람의 오답 때문에 잠길 수 있습니다. `maxMisses: 0`으로 설정하면 제한이 꺼집니다.

이 드라이버는 자체 스타일(`hasStyles(captcha)`)을 가지고 있으며, 미들웨어가 이를 페이지의 `<style>`에 넣습니다. 각 배경을 퍼즐의 두 배 크기로 축소한 사본은 프로세스 안에 보관되고, `cacheDirectory`를 지정하면 디스크에도 저장되며 소유자만 읽을 수 있습니다.

## 번역 {#translations}

모든 드라이버의 문구는 드라이버별 키(`noscript`, `image.label`, `pow.working`, `slider.hint`, ... `FormOptions` 참고)로 구분됩니다. 번역은 미들웨어의 `captchaTexts`로, 언어는 `locale`로 전달하세요.

## 직접 만드는 드라이버 {#your-own-driver}

`CaptchaInterface`를 구현하세요. `form(visitor, options)`는 폼의 필드를 HTML로 반환하고(모든 값은 이스케이프), `verify(visitor, input)`는 제출된 필드가 정답인지를 반환합니다. 둘 다 비동기일 수 있습니다. 어떤 오류든 반드시 실패로 처리해야 하며, 절대 통과로 처리해서는 안 됩니다. 폼에 스타일이 필요한 드라이버는 `styles()` 메서드도 가집니다.

## 참고 {#see-also}

- [미들웨어](middleware.md#what-the-middleware-does): 챌린지 폼.
- [동작 방식](how-it-works.md#verdicts).
