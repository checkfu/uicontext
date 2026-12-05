import type { Html } from "effect/ui/html"
import { SchemaEditor, type SchemaField } from "../../../../src/SchemaEditor.ts"

export const Parameters = <M>(h: Html.H<M>, value: ReadonlyArray<SchemaField>, changed: (value: ReadonlyArray<SchemaField>, valid: boolean) => M) =>
	SchemaEditor(h, {
		props: { label: "Parameters", value },
		onEmit: { RequestedChange: ({ value, valid }) => changed(value, valid) },
	})
