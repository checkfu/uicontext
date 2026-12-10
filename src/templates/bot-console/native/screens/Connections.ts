import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Effect, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { ConnectorStatus } from "../../../../Connect.core.ts"
import { only } from "../../../../Emit.ts"
import { ConnectorCatalog } from "../../../../native/Connect.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { connectorsOf, initialConnectorStatus, signIn } from "../../connectors.ts"
import { WatchBots } from "../../queries/WatchBots.ts"

// The apps bots work in, on a phone: the browser's catalog, searchable and filtered by kind. Each row
// says which bots use it; one whose sign-in expired says what stops until you reconnect.

const Message = UiSchema.TaggedEnum({
	RequestedConnect: { connection: Schema.String },
	CompletedConnect: { connection: Schema.String },
	RequestedDisconnect: { connection: Schema.String },
})

/** Stands in for an app's sign-in. */
const Connect = Command.make("bot-console/ConnectApp", { args: { connection: Schema.String } }, ({ connection }) =>
	Effect.as(signIn, Message.CompletedConnect({ connection })))

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingBottom: t.space.xxl },
	body: { paddingHorizontal: t.space.xl, gap: t.space.md },
	lead: { ...t.type.body, color: t.color.muted },
} as const))

export const ConnectionsScreen = Native.component({
	name: "ConnectionsScreen",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({ status: Schema.Record(Schema.String, ConnectorStatus) }),
	message: Message,
	reads: { theme: themeSource },
	queries: { bots: { query: WatchBots, args: () => ({}) } },
}).make({
	init: () => ({ status: initialConnectorStatus() }),
	update: {
		RequestedConnect: ($, { connection }) => $.evolve({ status: (all) => ({ ...all, [connection]: "connecting" }) }).run(Connect.make({ connection })),
		CompletedConnect: ($, { connection }) => $.evolve({ status: (all) => ({ ...all, [connection]: "connected" }) }),
		RequestedDisconnect: ($, { connection }) => $.evolve({ status: (all) => ({ ...all, [connection]: "disconnected" }) }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const bots = AsyncResult.getOrElse(h.queries.bots, () => [])
		return h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").pipe(pageScroll(h, h.props.page)).children(
			LargeTitle(h, h.props.page),
			h.view.style(s.body).children(
				h.text.style(s.lead).children("Apps your bots work in. Anything that sends, posts or orders still waits for your OK."),
				ConnectorCatalog(h, {
					key: "apps",
					props: { label: "Apps", layout: "row", searchable: true, searchPlaceholder: "Find an app", connectors: connectorsOf(bots, model.status) },
					onEmit: only({
						RequestedConnect: ({ id }) => Message.RequestedConnect({ connection: id }),
						RequestedReconnect: ({ id }) => Message.RequestedConnect({ connection: id }),
						RequestedDisconnect: ({ id }) => Message.RequestedDisconnect({ connection: id }),
					}),
				}),
			),
		)
	},
})
