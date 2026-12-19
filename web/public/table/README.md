# High Noon / static practice

Copy this entire directory to the static host as `/table/` and link to `/table/`. Use HTTP or HTTPS so the browser can load ES modules, WOFF2 fonts and images. No application server, wallet, local keys or bundle step is required. The parent website already includes this directory when built.

Choose a view and set leverage. Start a 30-second paper round against Doc. Both seats use the selected leverage, begin with $1,000 and share one price series. Take a position to qualify. Liquidated players are out. The highest eligible net return wins, even if both players lost paper equity. The original 0.03% simulated cost applies to each leg. No real charges, orders, deposits or prizes.

Drag the scene to look around from your chair. Use the target button to recenter. Tap the felt keys or use the lower toolbar. Choose Eco for a lower rendering resolution without the HD post-processing pass and shadow map. Small touch devices start in Eco. For phones use landscape.

| Key | Control |
| --- | --- |
| 1 / 2 / 3 | Long / Flat / Short |
| Q | Lean over the chart or return to the seat |
| B | Full Color or Black & White |
| M | Mute or unmute effects |
| Enter | Start or rematch |

## Price source

The only external runtime endpoint is [Hyperliquid public info](https://api.hyperliquid.xyz/info). The browser requests a BTC l2Book about once a second and uses its bid/ask midpoint. A separate candleSnapshot supplies the idle chart. The game samples the latest price every 250 ms. If no quote arrives within 2.5 seconds, a simulated preview starts. An active round switches to a labelled simulation after eight seconds without a fresh price. It remains simulated through the result. A rematch can resume live quotes. A simulation can start at a synthetic reference of $45,800. No user data is included in quote requests.

## File guide and asset credits

| Files | Origin and permission |
| --- | --- |
| index.html, table.css, boot.js, display.js | Local entry, controls, fixed chair, loading and HUD. Root monochrome filter and camera adapted from Frontier display.js, display.css and market.js. |
| actors.js, opponent.js, plates.js | PerpDuel’s own Frontier actor builder, custom gloves and seated trade and result animation, plus nameplates adapted from desks.js. No downloaded characters. |
| scene.js, materials.js | PerpDuel geometry from Frontier world.js, desks.js, felt.js and materials.js with custom shading and generated props. Cards, chips, markings, bottles, lighting and furniture are generated in code. |
| exchange.js, orderkeys.js | Adapted Frontier chart and original felt keys. |
| paper.js, round.js, prices.js | Frontier paper.mjs accounting, local timer and opponent decisions, browser feed adapted from feed.mjs. |
| sound.js | Local Web Audio saloon ambience and nonmusical effects. No external samples or music. |
| surfaces/wood_planks_dirt.jpg | [Poly Haven Wood Planks Dirt](https://polyhaven.com/a/wood_planks_dirt), [CC0](https://polyhaven.com/license) |
| surfaces/leather_white.jpg | [Poly Haven Leather White](https://polyhaven.com/a/leather_white), CC0 |
| surfaces/metal_plate_02.jpg | [Poly Haven Metal Plate 02](https://polyhaven.com/a/metal_plate_02), CC0 |
| fonts/ibm-plex-mono-latin-400-normal.woff2 | [IBM Plex Mono](https://github.com/google/fonts/tree/main/ofl/ibmplexmono), [SIL OFL 1.1](fonts/ibm-plex-mono-LICENSE.txt) |
| fonts/rye-latin-400-normal.woff2 | [Rye](https://github.com/google/fonts/tree/main/ofl/rye), [SIL OFL 1.1](fonts/rye-LICENSE.txt) |
| fonts/silkscreen-latin-400-normal.woff2 | [Silkscreen](https://github.com/google/fonts/tree/main/ofl/silkscreen), [SIL OFL 1.1](fonts/silkscreen-LICENSE.txt) |
| vendor/three.core.js, vendor/three.module.js | [Three.js r187](https://github.com/mrdoob/three.js/tree/r187), [MIT](vendor/three-LICENSE.txt) |

Original project code and art retain their existing ownership. Third-party terms above apply to their respective files. All three color maps come from the existing Frontier asset set. Surface relief and roughness are derived or generated on the client. The custom glass shader approximates highlights. No town model downloads, CSS font services or external scripts.

## Development checks

From the parent repository’s web directory, run `npm ci`, `npm run build` and `npm run test:table` with Node 24 and Chrome installed. The game itself only needs a modern WebGL 2 browser with import map support.
