import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Icon } from "../../../../native/Icon.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { ListChannels } from "../../queries/ListChannels.ts"
import { ReloadTeam } from "../../queries/ReloadTeam.ts"
import { TeamAssistantRoute } from "../../routes.ts"
import { Loaded } from "../Loaded.ts"

// The team's channels on a phone, the first screen: each with its topic. A row opens the channel
// over the list.

const ChannelsMessage = UiSchema.TaggedEnum({
	PressedChannel: { channel: Schema.String },
	PressedRetry: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingVertical: t.space.sm },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel },
	pressed: { backgroundColor: t.color.hover },
	text: { flex: 1, minWidth: 0, gap: 2 },
	name: { ...t.type.body, fontSize: t.font.lg, fontWeight: t.weight.medium, color: t.color.fg },
	topic: { ...t.type.meta, color: t.color.muted },
} as const))

export const ChannelsScreen = Native.component({
	name: "ChannelsScreen",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: ChannelsMessage,
	reads: { theme: themeSource },
	queries: { channels: { query: ListChannels, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: {
		PressedChannel: ($, { channel }) =>
			$.run(Router.push(TeamAssistantRoute, TeamAssistantRoute.Channel({ params: { channel } })).pipe(Command.asNoop)),
		PressedRetry: ($) => $.run(ReloadTeam.make()),
	},
	view: (h) => {
		const s = styles(themeOf(h))
		const t = themeOf(h)
		const page = h.props.page
		return h.view.style(s.screen).children(
			!AsyncResult.isSuccess(h.queries.channels) && LargeTitle(h, page),
			Loaded(h, h.queries.channels, {
				label: "Loading channels",
				failed: "Couldn't load the channels.",
				retry: ChannelsMessage.PressedRetry(),
				ready: (channels) =>
					// the large title sits right under the bar
					h.scroll.style(s.screen).contentContainerStyle({ ...s.content, ...(drawsLargeTitle(h, page) ? { paddingTop: 0 } : {}) }).pipe(pageScroll(h, page)).children(
						LargeTitle(h, page),
						...channels.map((c, i) =>
							Pressable(h, { onPress: ChannelsMessage.PressedChannel({ channel: c.id }), props: { ...pressFeedback(s.pressed) } })
								.key(c.id)
								.style(s.row)
								.prop("role", "button")
								.prop("accessibilityLabel", `#${c.name}. ${c.topic}`)
								.prop("testID", `channel-row-${c.id}`)
								.children(
									Icon(h, "chat", { size: 18, color: t.color.muted }),
									h.view.style(s.text).children(
										h.text.style(s.name).children(`#${c.name}`),
										h.text.style(s.topic).prop("numberOfLines", 1).children(c.topic),
									),
									i < channels.length - 1 && RowSeparator(h, { inset: t.space.xl + 18 + t.space.md }),
								)),
					),
			}),
		)
	},
})
