---
tags: [rwa-vault, design, screens]
updated: 2026-12-27
---
# 🎨 Screen Design Guide — every Moonlight screen, every module

**In plain words.** A dark, quiet room with one bright object in it: the gold, seen by moonlight. Few words, big letters, thin lines, nothing decorative that means nothing.

**Direction from Fahad, 2026-12-26:** the screens of the whole project take inspiration from the feel of mindcorpus.org. The brand stays our own.

**Name and colours from Fahad, 2026-12-27:** the project is called **Moonlight** on every screen. Silver and moon white replace gold, and a moon is part of the picture. The layout did not change.

> [!warning] Inspired by, never copied
> That site is copyrighted and says its code and designs may not be reproduced. Take the **mood** only. Do not open its source, and do not reuse its code, font files,
> particle brain, rainbow colours, page layouts, wording or logo. Everything below is our own.

## 1. The look
| Part | Rule |
|---|---|
| Background | black, one level only; no grey cards, shadows or gradients behind text |
| Text | moon white; secondary text a cool light grey with at least 4.5:1 contrast |
| Accent | **silver**, only for the light on the bar and the moon, and the main button. The current step is the only bright white one in its list |
| Moon | a small crescent beside the name and in the browser tab, on every screen. One large moon of grains beside the heading, on public and investor pages only; it never moves and never touches the text |
| States | LIVE green, PENDING grey, FROZEN blue, stale or refused soft orange, error rose; all a little cool. Always with the word, never colour alone |
| Headings | Bodoni Moda, large, one per page |
| Text and numbers | DM Sans; weights and amounts in even-width digits so columns line up |
| Structure | thin lines and empty space separate things, not boxes |
| Shape | square corners, thin borders. Main button filled, second button outlined |
| Motion | short and only to show a real change; off when the computer asks for reduced motion |

Both fonts are open licence. Ship the files with the app; do not load them from another site.

## 2. Our own picture: the bar made of grains
The public registry page opens with one large bar of gold drawn from fine silver grains. **It shows real data:** the bar is the reserve, the bright grains are tokens issued, the dim ones are what
may still be issued. FROZEN stops the grains; a stale slip dims them. The exact numbers are always written beside it. Drawing it must not delay the page or block the text.
Use it on public and investor pages only. Work screens stay plain.

## 3. Work screens
One job per page, one main button. Numbered steps. Plain sentences, no jargon, no raw error codes. A preview before anything is signed or sent. Addresses shortened, with copy and explorer links.
"Simulated custodian" and "test network" stay visible.

## 4. How it is built
Shared package `packages/ui`: colours and sizes as variables, fonts, button, field, step list, state label, data row, notice, preview dialog. All apps import it, so no app has its own colours.

## 5. Acceptance criteria
- **AC-UI-1** No colour or font is written outside `packages/ui`; a check in lint or test proves it.
- **AC-UI-2** Text contrast at least 4.5:1; every action works by keyboard with a visible focus mark.
- **AC-UI-3** Usable at 375 px and 1440 px wide with no sideways scrolling.
- **AC-UI-4** With reduced motion on, nothing moves and nothing is missing.
- **AC-UI-5** The bar's numbers equal the chain's, tested for LIVE, FROZEN and stale.
- **AC-UI-6** Fahad approves screenshots of the first screen before the rest are styled. *(Approved 2026-12-27: he loves the design and assets.)*

Up: [[Project Memory]] · Related: [[T6.4 - Screens Plan]], [[M10 - Clients]]
