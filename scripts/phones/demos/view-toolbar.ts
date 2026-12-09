import { ViewToolbar } from "../../../src/native/ViewToolbar.ts"
import { fields, scene } from "../demo.ts"

export default scene((h) => {
	const saved = { layout: "list" as const, filter: { match: "all" as const, conditions: [] }, sort: [], groupBy: null, hidden: [] }
	return ViewToolbar(h, {
		props: {
			label: "Issues",
			fields,
			view: { layout: "list", groupBy: "status", filter: { match: "all", conditions: [{ key: "labels", op: "is", value: ["bug"] }] } },
			views: [{ id: "all", label: "All issues", view: saved }, { id: "mine", label: "Mine", view: saved }, { id: "bugs", label: "Bugs", view: saved }],
			active: "all",
			count: { shown: 2, total: 3 },
		},
	})
})
