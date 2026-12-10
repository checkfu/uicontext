import type { Item, Property } from "../../../src/domain/Record.ts"
import { only } from "../../../src/Emit.ts"
import { Detail } from "../../../src/native/Detail.ts"
import { type Draw, fields, scene } from "../demo.ts"

// labels take a new one typed into their sheet: the app adds it and puts it on the record
const start: { readonly fields: ReadonlyArray<Property>; readonly record: Item } = {
	fields: fields.map((f) => (f.key === "labels" ? { ...f, create: "New label" } : f)),
	record: { id: "t1", title: "Fix the login loop", values: { status: "todo", labels: ["bug"], points: 3, urgent: false } },
}

const DetailDemo: Draw = (h, s) => {
	const state = s.get("state", start)
	const { record } = state
	return Detail(h, {
		key: "detail",
		props: { record, fields: state.fields, position: { index: 2, count: 40, previous: "t0", next: "t2" } },
		onEmit: only({
			RequestedEdit: ({ key, value }) => s.to("state", { ...state, record: { ...record, values: { ...record.values, [key]: value } } }),
			RequestedNewChoice: ({ key, label }) => {
				const value = label.toLowerCase().replace(/\s+/gu, "-")
				const held = record.values[key]
				return s.to("state", {
					fields: state.fields.map((f) => (f.key === key ? { ...f, options: [...(f.options ?? []), { value, label }] } : f)),
					record: { ...record, values: { ...record.values, [key]: [...(Array.isArray(held) ? held : []), value] } },
				})
			},
		}),
		slots: { body: h.text.children("Users get sent back to sign in.") },
	})
}

export default scene(DetailDemo)
