# BoothCaliper

Live site: https://peterkuo.github.io/booth-caliper/

Place a standard **90×54 mm** business card (or ISO 85.6×53.98 mm / US 88.9×50.8 mm card) flat beside a small sample to calibrate perspective locally, measure millimeter dimensions, enter accurate contact details while viewing the straightened card thumbnail, and export a **Factory Quotation Spec Card PNG**, **vCard (.vcf)**, and **delivery `.ics` calendar reminder** — 100% locally with zero upload.

## Features

- **100% local DLT Homography** with Hartley normalization and partial-pivoting Gaussian elimination (`homography.js`).
- **≥ 5% card area gate** warns automatically if the business card is too small/far away and stamps exported spec cards with a low-accuracy badge if bypassed.
- **3× touch-offset magnifier loupe** for accurate corner dragging and measurement endpoint placement on phones and tablets.
- **Photo / Flat Top-Down view toggle** plus a straightened business-card thumbnail beside the contact fields (no error-prone OCR).
- **Interactive demo sample** included so desktop users without a camera can verify Homography rectification (62.0 mm bracket width, 44.0 mm hole pitch) immediately.
- **Exporters**: Quotation Spec Card PNG (with native share when available), RFC 3.0 UTF-8 vCard (`.vcf`), and RFC 5545 iCalendar (`.ics` with `VALARM`).

## Limitations

- Measurements are valid **only on the same flat plane** as the business card. Tall 3D edges above the plane shift scale.
- Live camera preview requires HTTPS and camera permission; on HTTP or desktop without a camera, use photo upload or the interactive demo.
- Always verify critical engineering tolerances with a physical caliper before tooling.

## Page views & privacy

Images, contacts, and measurements never leave your device. On the official site, [GoatCounter](https://www.goatcounter.com/help/privacy) counts online page visits under the fixed path `/booth-caliper/` with a fixed title and random cache buster, excluding URL parameters, fragments, user input, and actions. Local previews, offline launches, and downloaded files skip counting.

## Updates and offline use

Browser tabs check for a new release each time you open or reload the page. An installed app keeps a separate copy; use **? → Check for updates and install** inside the installed app to upgrade it. Both modes work offline using their last complete copy.

With the page focused, press `Ctrl+S`, `⌘S`, or **? → Download offline HTML** to save a standalone single-file HTML copy (`offline.html`). That file never updates itself even online.

For iPhone and iPad, use Safari → Share → Add to Home Screen. For Android phones and tablets, open Chrome → ⋮ menu → Install or Add to Home screen.

Automatic selects the browser’s primary language or falls back to English. 18 languages are supported. Only your language preference and non-image draft metadata (card preset and contact fields) are stored locally.

## Development

Use Node.js 22.15+ or 24+ and Git. Run from the project root:

```sh
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

Public catalog: https://peterkuo.github.io/webApps/

## Author and license

I write under the pen name TaiOne, which sounds like Taiwan. If these little tools make your day a bit easier, I hope they’ll bring Taiwan a little closer to your heart.

[MIT License](LICENSE) · [Handoff](docs/HANDOFF.md)
