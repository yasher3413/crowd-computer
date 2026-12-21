# Design

A televised match, early evening. The stadium is the page. The interface is the broadcast graphics laid over it.

## Light

- One low sun from the south west (`SUN` in `src/renderer.js`). It lights the screen stand and leaves the west stands in shade.
- Warm direct light, cool sky light, violet haze over the town. Shadows are drawn once, at the start, because nothing that casts them moves much.
- The first person you see sits in the sun. Keep the registers in the north east stand.

## Colour

Each section is one hue: dark on the shirt, bright on the card. A stand reads as one block that sparkles as cards go up. Shirts and cards are listed in `src/renderer.js`.

| Section | Hue |
| --- | --- |
| Screen | indigo and yellow |
| Screen crew | blue |
| Memory | red and coral |
| Program | orange |
| Registers | pink |
| Arithmetic | green |
| Control | violet |

The interface borrows the two screen colours only. Indigo `#1c1552` is the plate, yellow `#ffb70a` means lit, up, or the main action. Cyan `#73dbff` means "watches", and appears nowhere else.

The concrete behind the screen is painted dark. That is what makes dark pixels look dark.

## Lettering

- **Anybody**, wide and heavy: the title on the grass, the roof signs, headings, the current instruction.
- **Archivo**: everything you read.

Both are in `fonts/` under the SIL Open Font License. Lettering in the stadium is drawn from the same files as the page.

## Interface

- Solid indigo plates with 6px corners. No outlines, no shadows, no blur.
- State is shown the way the crowd shows it: a small card, up and yellow or down and dim. The register bits, the person list and the speed slider all use it.
- The title is painted on the pitch. On a phone, where the pitch is cropped, it is a plate at the top.
- One yellow button at a time in each plate.
