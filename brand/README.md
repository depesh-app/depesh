# depesh logo

## The idea

depesh comes from "dépêche", a dispatch. The logo is the name on the yellow strip, the same strip that carries the
message down the thread on the website: depesh is what your message travels on. The symbol is a d on a square of strip.

## Files

| File | Use |
|---|---|
| `depesh-logo.svg` | The logo, on any background (the strip carries its own contrast) |
| `depesh-logo-black.svg`, `-white.svg` | One colour, the name cut out of the strip: print, stamps, embossing, photos |
| `depesh-symbol.svg` | The symbol: avatars, favicons, small spaces |
| `depesh-symbol-black.svg`, `-white.svg` | Symbol in one colour, the d cut out |
| `depesh-app-icon.svg` | App icon, full bleed: platforms round it, and the d stays inside the maskable safe zone |
| `depesh-wordmark*.svg` | The name alone, for places where the strip is already on screen |
| `png/` | 1024 px renders of the symbol and the app icon |

Both apps inline `depesh-logo.svg` (`packages/web/src/components/AppLogo.vue`, `website/src/components/Logo.astro`).
Web icons (favicon.svg, favicon.ico, apple-touch-icon, 192/512 and maskable icons, site.webmanifest) live in
`packages/web/public` and `website/public`. The share images, `website/public/og.png` and `og-fr.png`, show the landing's
opening scene: their source is `og/og.html`, rendered by `og/render.cjs` (`NODE_PATH=$(npm root -g) node brand/og/render.cjs`
with playwright-core installed globally) after `pnpm install`, which provides the fonts.

The name is Schibsted Grotesk at weight 600 (SIL Open Font License, which allows logo use), converted to outlines with
20 units of negative tracking. Never retype it in a font.

## Construction

- Logo: the name at an x-height of 120; the strip pads it by 66 on the sides, 52 above the ascenders and 46 below the
  descender, with corners at a fifth of its height.
- Symbol: a 256 square with 56 corners; the d is 176 tall, centred, 3 units above the middle to look centred.
- App icon: full-bleed square, the d 150 tall.

## Clear space and sizes

- Keep a clear zone equal to the strip's side padding around the logo, at the size it is used.
- Minimum height of the logo: 20 px on screen, 6 mm in print. Below that, or in square spaces, use the symbol.

## Colour

| Name | HEX | RGB | CMYK (approx.) | Pantone (nearest) |
|---|---|---|---|---|
| Telegram yellow | `#F2C230` | 242 194 48 | 0 20 80 5 | 7406 C |
| Ink | `#141518` | 20 21 24 | 17 13 0 91 | Black 6 C |
| Paper | `#FAFAF9` | 250 250 249 | 0 0 0 2 | - |

Check CMYK and Pantone with the printer: they are conversions, not proofs.

The strip is always yellow and the name always ink, on light and dark backgrounds alike. In one colour, the name is
cut out of a black or white strip.

## Don't

Stretch, rotate or recolour it · put the name in a colour other than ink, or the strip in one other than yellow ·
change the strip's padding or corners · add shadows, outlines, gradients or effects · set the full-colour logo on a
yellow background · retype the name.

Trademark clearance has not been searched: do it before registering the name or the mark.
