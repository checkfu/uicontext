import type { TreeNode } from "../../../src/TreeView.core.ts"
import { TreeView } from "../../../src/native/TreeView.ts"
import { padded } from "../demo.ts"

const tree: ReadonlyArray<TreeNode> = [
	{ id: "src", parent: null, label: "src" },
	{ id: "app", parent: "src", label: "App.ts", meta: "2 KB" },
	{ id: "routes", parent: "src", label: "routes.ts", meta: "1 KB" },
	{ id: "docs", parent: null, label: "docs", hasChildren: true },
	{ id: "readme", parent: null, label: "README.md" },
]

export default padded((h) => TreeView(h, { props: { label: "Files", nodes: tree, expanded: ["src"], selected: "app" } }))
