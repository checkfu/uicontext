import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import type { Property } from "../../../../src/domain/Record.ts"
import { InlineCreate } from "../../../../src/InlineCreate.ts"
import { sx } from "../../../../src/Sx.ts"

// open, as narrow as a phone, with long field names and long choices, and a refused request
const styles = stylex.create({ column: { inlineSize: 300 } })

const fields: ReadonlyArray<Property> = [
	{ key: "stage", label: "Stage", kind: "select", options: [{ value: "intake", label: "Waiting for the supplier’s signed paperwork" }] },
	{ key: "owner", label: "Responsible kitchen lead", kind: "person", empty: "Nobody yet", options: [{ value: "m", label: "Marguerite Okonkwo-Lindqvist" }] },
	{ key: "size", label: "Size", kind: "select", empty: "No size", options: [] },
]

export const InlineCreateWorstCase = (h: Html.H<never>) =>
	h.div.attrs(sx(styles.column)).children(InlineCreate(h, {
		props: {
			id: "walk-in",
			label: "Add a step to the walk-in fridge cleaning checklist",
			fields,
			values: { owner: "m" },
			describe: true,
			open: true,
			outcomes: [],
		},
		onEmit: { RequestedCreate: () => undefined },
	}))

export const example = { title: "Worst case" }
