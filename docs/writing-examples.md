# Writing examples

Each component page shows its examples straight from files in `www/src/examples/<slug>/`, where
`<slug>` is the item's key in `scripts/catalog.ts`. The preview runs the file and the Code tab
shows the same file, so what people see is what they copy. Nothing lists these files: add a folder
or a file and the page picks it up, with its heading and table of contents entry.

## Layout

```
www/src/examples/
  button/
    usage.ts        the Usage section: the import, then a minimal snippet
    demo.ts         the main example at the top of the page
    demo.still.ts   an overlay example's picture at rest (optional)
    sizes.ts        a named example under Examples
    with-icon.ts
    loading.ts
  table/
    demo.ts
    grouping.ts
    rows.ts         sample data an example imports, shown as another Code tab
  _shared/
    issues.ts       sample data several items use
```

- Name files in kebab-case. The name is also the anchor: `sizes.ts` is `#example-sizes`.
- `demo.ts` is the main example. Without one, the first example by `order` is.
- An item with only `usage.ts` keeps its gallery preview and gains a Usage section.
- An item without a folder keeps its gallery preview, with no Usage or Examples.

## An example file

Export one component (`Html.component(…)`) or one view function (`<M>(h: Html.H<M>) => …`),
and its metadata:

```ts
export const example = {
	title: "Loading",
	description: "While the request runs the button is disabled and says what it's doing.",
	order: 3,
}
```

- `title` (required) is the heading. Say what's different about this example: "Sizes", "With an
  icon", "Grouping", "A failed run". Not "Example 2".
- `description` is one sentence under the heading. Backticks become code.
- `order` places it among the item's examples, lowest first. Files without one follow, by name.
- `stage: "fill"` stretches the preview across the stage, for grids, boards and other wide views.

The metadata is read from the file's text without running it, so keep it a plain object literal of
strings and numbers.

Import the component from its source: `"../../../../src/…"` or `"../../../../registry/…"`. The
Code tab rewrites those paths to where the CLI installs them (`./ui/uicontext/components/…`), and
`"../_shared/issues.ts"` to `"./issues.ts"`.

A page renders all of an item's examples at once, so give each instance of a component that
agents can act on its own `agentId` (`"issues-grouped"`, `"issues-editing"`). When two share an
id, both still render; agents see the later one as `"issues-grouped#2"`, and the console warns.

Keep examples self-contained and short. If an example needs a server, stand it in with a
`Command` that waits and answers, and say so in a comment.

## Overlays at rest

An overlay example (a dialog, menu, sheet, palette or toast) shows only its trigger until someone
clicks it, so its preview and the components index's thumbnail would look empty. Draw what it opens
in `<example>.still.ts` beside it (`demo.still.ts` for `demo.ts`): export one view function that
draws the overlay as it looks open, usually with the component's `…Preview` view (`MenuPreview`,
`SheetPreview`, `ToastPreview`). The page renders it under the live example, inert and hidden from
assistive technology, and hides it while the real overlay is open. A still isn't shown as code.

## usage.ts

The Usage section shows the file's import of the item, then everything after the imports.

- Show how an app uses the component with `h`: its props, an event mapped to a message, and
  controlled state where the component has any.
- Keep it to the minimum that does something real. Variants belong in examples.
- It must typecheck like any other file. It isn't rendered, but it may export a component.

```ts
import { UiSchema } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import { Button } from "../../../../registry/button.ts"

const Message = UiSchema.TaggedEnum({ ClickedSave: {} })

export const SaveButton = (h: Html.H<typeof Message.Type>) =>
	Button(h, { variant: "outline" })
		.on("click", Message.ClickedSave())
		.children("Save changes")
```

## Sample data

- Realistic: the issues, people, runs and messages a working team would have. Names of people,
  plausible amounts and dates, statuses that tell a story.
- No lorem ipsum, no "Item 1", "Foo" or "Test".
- No real products, companies or brands. Make up neutral names: Northwind Freight, Halcyon Health.
- Data one item uses lives in its folder; data several items use lives in `_shared/`. An example
  shows each data file it imports as an extra Code tab.

