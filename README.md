<p align="center">
  <img src="www/public/favicon.svg" width="56" height="56" alt="">
</p>

<h1 align="center">UiContext</h1>

<p align="center">Components and app templates for <a href="https://github.com/Effect-TS/effect/tree/main/packages/effect/src/ui">Effect UI</a> and StyleX.<br>Installing an item copies its source into your app.</p>

<p align="center">
  <a href="https://uicontext.com/launch.mp4"><img src="www/public/launch-poster.jpg" width="720" alt="A 40-second tour of UiContext: live app templates and the install command"></a>
  <br>
  <a href="https://uicontext.com/launch.mp4">Watch the 40-second tour</a>
</p>

<p align="center"><a href="https://uicontext.com/docs">Docs</a> · <a href="https://uicontext.com/docs/components">Components</a> · <a href="https://uicontext.com/blocks">Templates</a></p>

## Install

Pin `effect`, which includes Effect UI, in your root `package.json`. Bun needs this before `add` works.

```json
{
  "overrides": {
    "effect": "4.2.2"
  }
}
```

Then add items from your app:

```sh
npx shadcn@latest add https://uicontext.com/r/app-setup.json
npx shadcn@latest add https://uicontext.com/r/data-grid.json
```

Start a whole app from a template:

```sh
npx shadcn@latest add https://uicontext.com/r/issue-tracker.json
```

Every template is listed at [uicontext.com/blocks](https://uicontext.com/blocks).

[Installation](https://uicontext.com/docs/installation) covers new apps, existing apps and monorepos. [Updating](https://uicontext.com/docs/updating) covers pinning and upgrades. [Testing](https://uicontext.com/docs/testing#kit-tests) covers the kit's own tests in your app, which tell what an edit or an update broke.

## Develop

```sh
bun install --frozen-lockfile
bun run dev       # the docs site
bun run verify    # everything CI runs
```

| Task | Command |
| --- | --- |
| Browser tests | `bun run test:browser` (needs Playwright Chromium, or set `CHROME_PATH`) |
| Install tests in fresh apps | `bun run test:consumer` |
| Strict budget | `bun run strict`: non-null assertions, `any`, casts and `Schema.Number` in `src/`, each family's count only goes down |
| Rebuild the registry | `bun run registry:generate` |
| Rebuild the API reference | `bun run api:generate` |
| Change theme values | edit `tokens/source.ts`, then `bun run tokens` |

## Deploy

CI deploys `www/dist` from `main` to Cloudflare Pages. To deploy by hand:

```sh
bun run verify
npx wrangler@4.169.1 pages deploy www/dist --project-name uicontext --branch main
```

MIT licensed.
