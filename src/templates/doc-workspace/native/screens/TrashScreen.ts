import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { ContextMenu, contextMenuClosed, ContextMenuState } from "../../../../native/ContextMenu.ts"
import { ConfirmDialog } from "../../../../native/Dialog.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { since } from "../../../shared/clock.ts"
import { ListTrash } from "../../queries/ListTrash.ts"
import { DocWorkspaceRoute, pageRoute } from "../../routes.ts"

import { listStyles, PageRow } from "../rows.ts"
import { formatCount } from "../../../../domain/Format.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { DeletePageForever, RestorePage } from "../../writes.ts"

// The trash: pages moved there, newest first, each with Restore. Restoring says so in a toast. A
// long press offers Open, Restore and Delete forever, which asks first.

const TrashMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PressedPage: { page: Schema.String },
	PressedRestore: { page: Schema.String },
	Restored: { page: Schema.String, title: Schema.String },
	ChangedMenu: { menu: ContextMenuState },
	PickedAction: { action: Schema.String, page: Schema.String },
	ConfirmedDelete: {},
	CanceledDelete: {},
})

const open = (page: string) => Router.push(DocWorkspaceRoute, pageRoute(page)).pipe(Command.asNoop)

const restore = (page: string, trash: ReadonlyArray<{ readonly page: { readonly id: string; readonly title: string } }>) => {
	const title = trash.find((t) => t.page.id === page)?.page.title || "Untitled"
	return RestorePage.make({ page }).pipe(Command.map((restored) => TrashMessage.Restored({ page: restored, title })))
}

export const TrashScreen = Native.component({
	name: "TrashScreen",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({
		menu: ContextMenuState,
		/** the page Delete forever asks about */
		deleting: Schema.NullOr(Schema.String),
	}),
	message: TrashMessage,
	reads: { theme: themeSource },
	queries: { trash: { query: ListTrash, args: () => ({}) } },
}).make({
	init: () => ({ menu: contextMenuClosed, deleting: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadDocs.make()),
		PressedPage: ($, { page }) => $.run(open(page)),
		PressedRestore: ($, { page }) => $.run(restore(page, AsyncResult.getOrElse($.queries.trash, () => []))),
		Restored: ($, { page, title }) => $.send(ToastProvider, showToast({ id: `restored:${page}`, title: `Restored ${title}`, variant: "success" })),
		ChangedMenu: ($, { menu }) => $.evolve({ menu }),
		PickedAction: ($, { action, page }) => {
			if (action === "delete") return $.evolve({ menu: contextMenuClosed, deleting: page })
			return $.evolve({ menu: contextMenuClosed }).run(action === "restore" ? restore(page, AsyncResult.getOrElse($.queries.trash, () => [])) : open(page))
		},
		ConfirmedDelete: ($) => ($.model.deleting === null ? $.model : $.evolve({ deleting: null }).run(DeletePageForever.make({ page: $.model.deleting }))),
		CanceledDelete: ($) => $.evolve({ deleting: null }),
	},
	view: (h, model) => {
		const s = listStyles(themeOf(h))
		const result = h.queries.trash
		const page = h.props.page
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, result, { label: "Loading the trash", fill: true, retry: TrashMessage.PressedRetry(), ready: () => null }))
		if (result.value.length === 0) return h.view.style(s.screen).children(LargeTitle(h, page), EmptyState(h, { title: "The trash is empty", hint: "Pages you delete wait here.", headingLevel: 2 }))
		const titleOf = (id: string | null) => result.value.find((t) => t.page.id === id)?.page.title || "Untitled"
		const inside = result.value.find((t) => t.page.id === model.deleting)?.children.length ?? 0
		const list = h.scroll.style(s.screen).contentContainerStyle(s.content).pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			...result.value.map(({ page, children, deletedAt }) => PageRow(h, {
				key: page.id,
				icon: page.icon ?? "📄",
				title: page.title,
				detail: children.length === 0 ? undefined : `With ${formatCount(children.length, "page")} inside`,
				when: since(deletedAt, h.props.now),
				onPress: TrashMessage.PressedPage({ page: page.id }),
				onLongPress: TrashMessage.ChangedMenu({ menu: { open: true, target: page.id, submenu: null } }),
				end: Button(h, { label: "Restore", size: "sm", onPress: TrashMessage.PressedRestore({ page: page.id }), testID: `restore-${page.id}` }),
				testID: `trash-${page.id}`,
			})),
		)
		return h.view.style(s.screen).children(
			ContextMenu(h, {
				state: model.menu,
				title: titleOf(model.menu.target),
				onStateChange: (menu) => TrashMessage.ChangedMenu({ menu }),
				entries: [
					{ _tag: "Item", value: "open", label: "Open" },
					{ _tag: "Item", value: "restore", label: "Restore" },
					{ _tag: "Item", value: "delete", label: "Delete forever", tone: "danger" },
				],
				onSelect: (event, target) => (event._tag === "RequestedPick" && target !== null ? TrashMessage.PickedAction({ action: event.value, page: target }) : undefined),
				fill: true,
				view: () => list,
			}),
			ConfirmDialog(h, {
				open: model.deleting !== null,
				title: `Delete “${titleOf(model.deleting)}” forever?`,
				description: inside === 0 ? "It can’t be brought back." : `It and the ${formatCount(inside, "page")} inside can’t be brought back.`,
				confirmLabel: "Delete forever",
				onCancel: TrashMessage.CanceledDelete(),
				onConfirm: TrashMessage.ConfirmedDelete(),
			}),
		)
	},
})
