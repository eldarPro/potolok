---
name: verify
description: Build, launch and drive ceiling-app (Ionic/React + Konva canvas) to verify changes at runtime with Playwright screenshots.
---

# Verify ceiling-app

## Launch

```bash
npm run dev -- --port 5199 --strictPort   # vite, base '/' in dev
```

No backend; all state lives in localStorage (`ceiling_projects`, `ceiling_fabrics`, …).

## Drive with Playwright

Playwright is in devDependencies but scripts outside the repo must import it by
absolute path: `import { chromium } from '/…/ceiling-app/node_modules/playwright/index.mjs'`.
Use a mobile-ish viewport (420×900) — the UI is phone-first.

Seed a project + room directly, then deep-link to the editor:

```js
await page.goto(BASE);
await page.evaluate(p => localStorage.setItem('ceiling_projects', JSON.stringify([p])), project);
await page.goto(`${BASE}/project/${projectId}/room/${roomId}`);
```

Sign-in gate: in dev (no `VITE_AUTH_URL`) the app opens on the welcome slides
until `ceiling_auth` exists. Seed it together with the data, or go through the
flow itself: for a +79… number the stub confirms the operator's window 5 s after
«Продолжить» (a number ending in 0: the window fails then → the cards with
«Окно не пришло»); «Получить код по-другому» and other numbers → three cards:
Telegram and WhatsApp code `1234`, call code `4567`. Stub limits: 3 message
codes and 2 calls (10 s apart) per attempt → «Слишком много кодов». Full walk:
`screenshots/auth-channel-choice/verify.mjs`.

```js
localStorage.setItem('ceiling_auth', JSON.stringify({ phone: '+79123456789', token: 'stub',
  trialEndsAt: new Date(Date.now() + 7 * 864e5).toISOString(), signedInAt: new Date().toISOString(), bannerHidden: true }));
```

Room shape: see `createRoom()` in `src/lib/storage.ts` (empty `points`, `scale: 50`).

## Canvas gotchas

- The drawing is Konva → nothing queryable in the DOM. Evidence = screenshots
  plus pixel-count probes via `canvas.getContext('2d').getImageData(...)`.
- Fastest way to a closed polygon: empty room → click «готовые шаблоны» →
  pick a template by its Russian name («Прямоугольник», «Г-образная», …).
- Drawing by mouse clicks: grid snap is 40 px; with an empty room the viewport
  is identity, so world coords = client coords − canvas bbox origin.
- Mouse clicks in draw mode place a point on anything but a placed vertex
  (wall hit bands, the preview line); closing = click within 24 px of point 0.
- After a committed polygon exists, vertex screen position = replicate
  `fitView`: `padY = min(60, H·0.15)`, `padTop = max(padY, 88)` (toolbar), `scale = min(4, (W−120)/bw, (H−padTop−padY)/bh)`, bbox centred between padTop and H−padY.
- Clear the drawing via the ⋮ toolbar menu → «Очистить чертёж» (remounts the
  canvas via `canvasKey`).
