import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { FileBrowser, type FileItem } from "../../../../src/FileBrowser.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 44rem)" } })

// what a coding agent wrote while it worked: open to read, not to change
const files: ReadonlyArray<FileItem> = [
	{ id: "src", name: "src", kind: "folder", parent: null, modified: "2026-03-04" },
	{ id: "test", name: "test", kind: "folder", parent: null, modified: "2026-03-04" },
	{ id: "a1", name: "billing.ts", kind: "file", parent: "src", size: 7_412, modified: "2026-03-04" },
	{ id: "a2", name: "invoice.ts", kind: "file", parent: "src", size: 3_120, modified: "2026-03-04" },
	{ id: "a3", name: "billing.test.ts", kind: "file", parent: "test", size: 4_870, modified: "2026-03-04" },
	{ id: "a4", name: "plan.md", kind: "file", parent: null, size: 2_204, modified: "2026-03-04" },
	{ id: "a5", name: "migration.sql", kind: "file", parent: null, size: 918, modified: "2026-03-04" },
	{ id: "a6", name: "results.json", kind: "file", parent: null, size: 15_660, modified: "2026-03-04" },
]

export const AgentWorkspace = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		FileBrowser(h, { key: "workspace", props: { id: "workspace", label: "Workspace", items: files, readOnly: true } }),
	)

export const example = { title: "An agent's workspace", description: "readOnly: files open, but nothing moves, renames or goes.", order: 1 }
