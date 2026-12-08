import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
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
import { RestorePage } from "../../writes.ts"

// The trash: pages moved there, newest first, each with Restore. Restoring says so in a toast with
// Open. Deleting for good stays in the browser.

const TrashMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PressedPage: { page: Schema.String },
	PressedRestore: { page: Schema.String },
	Restored: { page: Schema.String, title: Schema.String },
})

export const TrashScreen = Native.component({
	name: "TrashScreen",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: TrashMessage,
	reads: { theme: themeSource },
	queries: { trash: { query: ListTrash, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: {
		PressedRetry: ($) => $.run(ReloadDocs.make()),
		PressedPage: ($, { page }) => $.run(Router.push(DocWorkspaceRoute, pageRoute(page)).pipe(Command.asNoop)),
		PressedRestore: ($, { page }) => {
			const title = AsyncResult.getOrElse($.queries.trash, () => []).find((t) => t.page.id === page)?.page.title || "Untitled"
			return $.run(RestorePage.make({ page }).pipe(Command.map((restored) => TrashMessage.Restored({ page: restored, title }))))
		},
		Restored: ($, { page, title }) => $.send(ToastProvider, showToast({ id: `restored:${page}`, title: `Restored ${title}`, variant: "success" })),
	},
	view: (h) => {
		const s = listStyles(themeOf(h))
		const result = h.queries.trash
		const page = h.props.page
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, result, { label: "Loading the trash", fill: true, retry: TrashMessage.PressedRetry(), ready: () => null }))
		if (result.value.length === 0) return h.view.style(s.screen).children(LargeTitle(h, page), EmptyState(h, { title: "The trash is empty", hint: "Pages you delete wait here.", headingLevel: 2 }))
		return h.scroll.style(s.screen).contentContainerStyle(s.content).pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			...result.value.map(({ page, children, deletedAt }) => PageRow(h, {
				key: page.id,
				icon: page.icon ?? "📄",
				title: page.title,
				detail: children.length === 0 ? undefined : `With ${formatCount(children.length, "page")} inside`,
				when: since(deletedAt, h.props.now),
				onPress: TrashMessage.PressedPage({ page: page.id }),
				end: Button(h, { label: "Restore", size: "sm", onPress: TrashMessage.PressedRestore({ page: page.id }), testID: `restore-${page.id}` }),
				testID: `trash-${page.id}`,
			})),
		)
	},
})
