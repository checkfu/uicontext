import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Layer, Schema } from "effect"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { DocWorkspaceRoute, SIDEBAR } from "../../routes.ts"
import { DocsLive } from "../../services/Docs.ts"
import { localeSource } from "../../../../Locale.ts"
import { OpenDailyNote } from "../../writes.ts"

// `/today`: the daily note. It asks for today's page (made the first time) and replaces itself with
// it, so the link is the same every day and Back skips this stop.

const TodayMessage = UiSchema.TaggedEnum({ FoundNote: { id: Schema.String } })

export const TodayPageNoDeps = Html.component({
	name: "TodayPage",
	props: Schema.Struct({}),
	model: Schema.Struct({}),
	message: TodayMessage,
	reads: { locale: localeSource },
}).make({
	init: ($) => $.set({}).run(OpenDailyNote.make({ section: "private" }).pipe(Command.map((id) => TodayMessage.FoundNote({ id })))),
	update: {
		FoundNote: ($, { id }) => $.run(Router.replace(DocWorkspaceRoute, DocWorkspaceRoute.Page({ params: { id } })).pipe(Command.asNoop)),
	},
	view: (h) => h.div.attrs(sx(frame.page)).children(PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Today" }] }), SkeletonList(h, { label: "Opening today’s note", shape: "text", count: 4 })),
})

export const TodayPage = TodayPageNoDeps.pipe(Component.provide(OpenDailyNote.layer.pipe(Layer.provide(DocsLive))))
