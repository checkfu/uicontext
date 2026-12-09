import { Search } from "../../../src/native/Search.ts"
import { scene } from "../demo.ts"

export default scene((h) => Search(h, {
	props: {
		query: "launch",
		results: [{ id: "r1", title: "Launch plan", source: "Docs", meta: "2d" }, { id: "r2", title: "Launch retro", source: "Docs" }, { id: "r3", title: "Launch checklist", source: "Issues" }],
		status: "ready",
		sources: [{ id: "docs", label: "Docs", count: 2 }, { id: "issues", label: "Issues", count: 1 }],
	},
}))
