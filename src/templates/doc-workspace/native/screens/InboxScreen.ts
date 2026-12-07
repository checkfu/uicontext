import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { since } from "../../../shared/clock.ts"
import { type InboxItem, nameOf } from "../../domain/Doc.ts"
import { GetInbox } from "../../queries/GetInbox.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { DocWorkspaceRoute, pageRoute } from "../../routes.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { listStyles, PageRow } from "../rows.ts"

// What waits on you: your pages whose verification runs out, then mentions of you. A row opens the
// page, at the mention.

const InboxMessage = UiSchema.TaggedEnum({ PressedRetry: {}, PressedItem: { page: Schema.String, block: Schema.NullOr(Schema.String) } })

export const InboxScreen = Native.component({
	name: "InboxScreen",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({}),
	message: InboxMessage,
	reads: { theme: themeSource },
	queries: {
		inbox: { query: GetInbox, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({}),
	update: {
		PressedRetry: ($) => $.run(ReloadDocs.make()),
		PressedItem: ($, { page, block }) => $.run(Router.push(DocWorkspaceRoute, pageRoute(page, block)).pipe(Command.asNoop)),
	},
	view: (h) => {
		const s = listStyles(themeOf(h))
		const { now } = h.props
		const result = h.queries.inbox
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(QueryView(h, result, { label: "Loading your inbox", fill: true, retry: InboxMessage.PressedRetry(), ready: () => null }))
		const items = result.value
		if (items.length === 0) return h.view.style(s.screen).children(EmptyState(h, { title: "Nothing waiting on you", hint: "Reminders to verify your pages, and mentions of you, show up here.", headingLevel: 2 }))
		const tree = AsyncResult.getOrElse(h.queries.workspace, () => null)?.pages ?? []
		const row = (item: InboxItem) => {
			const page = tree.find((p) => p.id === item.page)
			const title = page?.title || "Untitled"
			const mention = item.kind === "mention"
			return PageRow(h, {
				key: item.id,
				icon: page?.icon ?? "📄",
				title: mention ? `${nameOf(item.actor ?? "")} mentioned you in ${title}` : title,
				detail: mention ? item.excerpt : `Verification ${item.kind === "expired" ? "ran" : "runs"} out ${since(item.at, now)}. Check it, then verify it again.`,
				onPress: InboxMessage.PressedItem({ page: item.page, block: item.block ?? null }),
				testID: `inbox-${item.id}`,
			})
		}
		const reminders = items.filter((i) => i.kind !== "mention")
		const mentions = items.filter((i) => i.kind === "mention")
		return h.scroll.style(s.screen).contentContainerStyle(s.content).children(
			reminders.length > 0 && h.text.key("verify").style(s.group).prop("role", "heading").children("Pages to verify"),
			...reminders.map(row),
			mentions.length > 0 && h.text.key("mentions").style(s.group).prop("role", "heading").children("Mentions"),
			...mentions.map(row),
		)
	},
})
