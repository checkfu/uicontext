import { only } from "../../../src/Emit.ts"
import type { Item } from "../../../src/domain/Record.ts"
import { RecordList } from "../../../src/native/RecordList.ts"
import { type Draw, fields, issues, scene } from "../demo.ts"

// a long press opens a row's sheet: Select, its fields' choices, then the app's entries
const menu = { entries: [{ _tag: "Item" as const, value: "archive", label: "Put away" }] }

const ListDemo: Draw = (h, s) => {
	const records = s.get<ReadonlyArray<Item>>("records", issues)
	return RecordList(h, {
		key: "list",
		props: { label: "Issues", records, fields, view: { groupBy: "status" }, create: "New issue", shortcuts: [{ key: "s", field: "status" }, { key: "l", field: "labels" }], menu },
		onEmit: only({
			RequestedEdit: ({ item, key, value }) => s.to("records", records.map((r) => (r.id === item ? { ...r, values: { ...r.values, [key]: value } } : r))),
			RequestedAction: ({ items }) => s.to("records", records.filter((r) => !items.includes(r.id))),
		}),
	})
}

export default scene(ListDemo)
