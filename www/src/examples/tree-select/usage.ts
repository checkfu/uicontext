import type { Html } from "effect/ui/html"
import { TreeSelect, type TreeNode } from "../../../../src/TreeSelect.ts"

export const Folder = <M>(h: Html.H<M>, folders: ReadonlyArray<TreeNode>, value: ReadonlyArray<string>, chose: (value: ReadonlyArray<string>) => M) =>
	TreeSelect(h, {
		props: { label: "Move to", nodes: folders, value },
		onEmit: { RequestedChange: ({ value }) => chose(value) },
	})
