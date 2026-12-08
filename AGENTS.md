# uicontext

Before pushing, run `bun run typecheck && bun run lint` and the tests next to what you changed
(`bun x vitest run <file>`, or `bun run test:browser <file>` for browser behavior).

Pull requests run Typecheck and Checks only. The install, browser, accessibility, layout and Safari
jobs run after merge. For a change to a template, the registry or the site, run `bun run verify`
before pushing.

After adding, moving or renaming a file under `src/` or `registry/`, run
`bun run registry:generate` and commit `registry.json`.

Theme values come from `tokens/source.ts`. Change them there, then run `bun run tokens`.
