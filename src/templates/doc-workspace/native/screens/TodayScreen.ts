import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { DocWorkspaceRoute, pageRoute } from "../../routes.ts"
import { OpenDailyNote } from "../../writes.ts"

// `/today`: asks for today's note, made the first time, and replaces itself with it, so Back skips
// this stop.

const TodayMessage = UiSchema.TaggedEnum({ FoundNote: { id: Schema.String } })

const styles = themed((t) => ({ screen: { flex: 1, padding: t.space.xl, gap: t.space.lg, backgroundColor: t.color.app } } as const))

export const TodayScreen = Native.component({
	name: "TodayScreen",
	props: Schema.Struct({}),
	model: Schema.Struct({}),
	message: TodayMessage,
	reads: { theme: themeSource },
}).make({
	init: ($) => $.set({}).run(OpenDailyNote.make({ section: "private" }).pipe(Command.map((id) => TodayMessage.FoundNote({ id })))),
	update: {
		FoundNote: ($, { id }) => $.run(Router.replace(DocWorkspaceRoute, pageRoute(id)).pipe(Command.asNoop)),
	},
	view: (h) => h.view.style(styles(themeOf(h)).screen).prop("accessibilityLabel", "Opening today's note").children(Skeleton(h, { lines: 4 })),
})
