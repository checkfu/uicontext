# The kit in this app

These files were copied from UiContext (MIT, see `LICENSE`): components, blocks and app templates
for Effect UI and StyleX. Installing one copies its source, and the files it imports, into this
folder.

## Where a file came from

`uicontext.lock.json`, at the app's root, records each installed item, the commit it came from, and a
hash of every file as it was installed. An install from uicontext.com comes from the newest commit
that passed every check:

    curl -s https://uicontext.com/r/commit.txt
    node scripts/uicontext-lock.ts record <sha> app-setup app-bootstrap app-shell

A release is a tag. `https://uicontext.com/r/version.txt` names the one the site serves; when the
commit you installed is that tag's, record it by name, and the lock and `status` say `v0.0.1`:

    curl -s https://uicontext.com/r/version.txt
    node scripts/uicontext-lock.ts record v0.0.1 app-setup app-bootstrap app-shell

A file copied by hand is given the commit it came from:

    node scripts/uicontext-lock.ts adopt <sha> src/ui/uicontext/components/Composer.ts

Commit the lock with the files.

## Bringing in a newer commit

    node scripts/uicontext-lock.ts status
    node scripts/uicontext-lock.ts update <sha> app-shell --dry-run
    node scripts/uicontext-lock.ts update <sha> app-shell

`status` lists the files edited since they were installed. `update` replaces a file you have not
edited, merges your edits with upstream's, and leaves conflict markers where both changed the same
lines: fix those, then `record` the new commit. `--dry-run` says what an update would do, conflicts
included, and writes nothing. The scripts run with Node 22.18 or later, or Bun, and need git on the
path; they read a commit's files from GitHub, or from a checkout with `--source <dir>`. Last, bring
in the new commit's tests and run them, as "Testing what you changed" below shows.

## Changing what is here

A change to how a piece looks or behaves in this app belongs beside the piece, not inside it: write
one of the app's own view functions or components around it, and pass what it takes. A change inside
a file here is one fewer that an update can merge. A fault in a piece is fixed in uicontext and
brought in with `update`.

## Testing what you changed

The kit tests every piece. `scripts/uicontext-tests.ts` brings the tests of the items you name, and
of the items they installed with, into `test/uicontext/`, from the commit the lock records for each,
with their imports pointing at the files in this folder:

    node scripts/uicontext-tests.ts add app-shell
    npx vitest run test/uicontext

The setup brings no test runner. The first `add` names what its tests need, at the versions the kit
develops with, as an `npm install -D` line: run it, then `add` again. It then writes a
`vitest.config.ts` beside the Vite config; an app with one of its own keeps it.

They test the installed copy, so run them after an edit inside a piece, and first after `update`
(`add --overwrite` then takes the newer commit's tests). A test that needs a piece this app hasn't
installed is left out, and the script says which item brings it.

## Seeing what the app does

`vite dev` puts the Effect UI DevTools in the corner of the page: every message, what it changed, and
the page as it was at each one. It also serves them to agents over MCP at `http://127.0.0.1:4774/mcp`.
A build has neither. Options go to `DevToolsVite.plugin` in `vite.config.ts`, such as
`{ overlay: false }`, or a `port` for each of two apps that run at once.

## What else the kit has

This folder holds only what was installed. Every piece and app template is listed at
uicontext.com/blocks, each with its install command and its API. Before writing a surface by hand (a
command menu, a search page, a picker), look for it there: an agent can ask the UiContext server
(`npx uicontext-mcp`, see uicontext.com/docs/agents).
