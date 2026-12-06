import type { Html } from "effect/ui/html"
import { FileBrowser, type FileItem } from "../../../../src/FileBrowser.ts"

export const Drive = <M>(h: Html.H<M>, items: ReadonlyArray<FileItem>, folder: string | null, on: {
	open: (id: string) => M
	move: (ids: ReadonlyArray<string>, to: string | null) => M
	rename: (id: string, name: string) => M
	remove: (ids: ReadonlyArray<string>) => M
	newFolder: (parent: string | null) => M
	browse: (folder: string | null) => M
}) =>
	FileBrowser(h, {
		props: { label: "Team drive", items, value: folder },
		onEmit: {
			RequestedOpen: ({ id }) => on.open(id),
			RequestedMove: ({ ids, to }) => on.move(ids, to),
			RequestedRename: ({ id, name }) => on.rename(id, name),
			RequestedDelete: ({ ids }) => on.remove(ids),
			RequestedCreateFolder: ({ parent }) => on.newFolder(parent),
			RequestedChange: ({ value }) => on.browse(value),
		},
	})
