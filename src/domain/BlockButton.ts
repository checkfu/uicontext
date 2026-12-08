import { Schema } from "effect"
import { FieldSet } from "./Automation.ts"
import type { Property } from "./Record.ts"

// A button in a page: pressing it runs its steps in order. It can put blocks under itself (a
// checklist, a meeting's headings) and add a row to a database with fields set ("Add a task, set
// Status to Doing and Owner to the person"). The block keeps its steps, so a copied, synced or
// restored button does the same. The editor puts the blocks in; the app adds the rows. No host.

/** One thing a button does: put blocks under it (written as Markdown), or add a row to `collection` with `set` filled in. */
export const ButtonStep = /* @__PURE__ */ Schema.Union([
	Schema.Struct({ kind: Schema.Literal("insert"), markdown: Schema.String }),
	Schema.Struct({ kind: Schema.Literal("add"), collection: Schema.String, set: Schema.Array(FieldSet) }),
])
export type ButtonStep = typeof ButtonStep.Type

export const BlockButton = /* @__PURE__ */ Schema.Struct({ steps: Schema.Array(ButtonStep) })
export type BlockButton = typeof BlockButton.Type

/** A database a button can add rows to: its id, title and fields. */
export interface ButtonTarget {
	readonly id: string
	readonly title: string
	readonly fields: ReadonlyArray<Property>
}

/** The steps the app carries out: the rows to add. */
export const appSteps = (button: BlockButton | undefined) => (button?.steps ?? []).filter((step) => step.kind === "add")
