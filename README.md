# UiContext

Components and app templates for [Effect UI](https://github.com/Effect-TS/ui) and StyleX. Installing an item copies its source into your app, so you own and edit it.

[Docs](https://uicontext.com/docs) · [Components](https://uicontext.com/docs/components) · [Templates](https://uicontext.com/blocks)

## Install

Pin Effect UI in your root `package.json`. Bun needs this before `add` works.

```json
{
  "overrides": {
    "@effect/ui": "https://pkg.pr.new/Effect-TS/ui/@effect/ui@9d672ab",
    "effect": "4.1.7"
  }
}
```

Then add items from your app:

```sh
npx shadcn@latest add checkfu/uicontext/app-setup
npx shadcn@latest add checkfu/uicontext/data-table
```

Start a whole app from a template:

```sh
npx shadcn@latest add checkfu/uicontext/issue-tracker
```

Templates: `issue-tracker`, `doc-workspace`, `automation-builder`, `tables`, `coding-agent-workspace`, `team-assistant`, `bot-console` and `personal-assistant`.

[Installation](https://uicontext.com/docs/installation) covers new apps, existing apps and monorepos. [Updating](https://uicontext.com/docs/updating) covers pinning and upgrades.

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
| Rebuild the registry | `bun run registry:generate` |
| Rebuild the API reference | `bun run api:generate` |
| Change theme values | edit `tokens/source.ts`, then `bun run tokens` |

Read these before you change components:
- [Design domain](docs/design-domain.md)
- [Writing examples](docs/writing-examples.md)
- [Integration notes](docs/integration-notes.md)
- [Migration](docs/migration.md)

## Deploy

CI deploys `www/dist` from `main` to Cloudflare Pages. To deploy by hand:

```sh
bun run verify
npx wrangler@4.169.1 pages deploy www/dist --project-name uicontext --branch main
```

The site prerenders each page in `www/src/pages.ts`; add new routes there. Style light and dark through `html[data-appearance]`, never in page markup.

MIT licensed.
