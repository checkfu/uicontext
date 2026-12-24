import { AsyncResult } from "effect/reactivity"
import { Command, Component, UiSchema } from "effect/ui"
import { Html, HtmlFiles } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { DateTime, Effect, Layer, Schema } from "effect"
import { SidebarButton } from "../../../../AppShell.ts"
import { AuditLog, auditToCsv, filterAudit } from "../../../../Audit.ts"
import { only } from "../../../../Emit.ts"
import { QueryView } from "../../../../QueryView.ts"
import { sx } from "../../../../Sx.ts"
import { color, density, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { activityFilters, activityLead } from "../../activity.ts"
import { GetActivity, ReloadActivity } from "../../queries/Activity.ts"
import { BotsLive } from "../../services/Bots.ts"

// `/activity`: every turn, approval, routine run and change in the workspace, newest first, with
// who did it, for whom, and how it ended. Filter by kind, who and outcome, or search. What was said
// in a chat is never here.

const phone = "@container activity (max-width: 639px)"

const styles = stylex.create({
	root: { containerName: "activity", containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, height: "100%", backgroundColor: color.panel },
	head: { display: "flex", alignItems: "center", gap: space.sm, flexShrink: 0, minHeight: density.header, paddingInline: { default: space.xxl, [phone]: space.sm },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	title: { margin: 0, flexGrow: 1, fontSize: font.sm, fontWeight: weight.medium },
	scroll: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	body: { display: "flex", flexDirection: "column", gap: space.lg, width: "100%", maxWidth: 1040, marginInline: "auto", boxSizing: "border-box", padding: { default: space.xxl, [phone]: space.lg } },
	lead: { margin: 0, fontSize: font.sm, color: color.muted },
})

const ActivityPageMessage = UiSchema.TaggedEnum({
	ChangedFilters: { selected: Schema.Record(Schema.String, Schema.String) },
	ChangedQuery: { query: Schema.String },
	ClickedRetry: {},
	ClickedExport: {},
})

// the rows the filters and search show, as a file named for the day it was made
const DownloadActivity = Command.make("bot-console/DownloadActivity", { args: { text: Schema.String } }, ({ text }) =>
	DateTime.now.pipe(
		Effect.flatMap((now) => HtmlFiles.download(new File([text], `bots-activity-${DateTime.formatIsoDateUtc(now)}.csv`, { type: "text/csv" }))),
		Effect.as(Component.noop),
	))

export const ActivityPageNoDeps = Html.component({
	name: "ActivityPage",
	props: Schema.Struct({ sidebarId: Schema.String }),
	model: Schema.Struct({ selected: Schema.Record(Schema.String, Schema.String), query: Schema.String }),
	message: ActivityPageMessage,
	queries: { activity: { query: GetActivity, args: () => ({}) } },
}).make({
	init: () => ({ selected: {}, query: "" }),
	update: {
		ChangedFilters: ($, { selected }) => $.evolve({ selected }),
		ChangedQuery: ($, { query }) => $.evolve({ query }),
		ClickedRetry: ($) => $.run(ReloadActivity.make({})),
		ClickedExport: ($) => {
			if (!AsyncResult.isSuccess($.queries.activity)) return $.model
			const { entries } = $.queries.activity.value
			const shown = filterAudit(entries, activityFilters(entries), $.model.selected, $.model.query)
			return $.run(DownloadActivity.make({ text: auditToCsv(shown) }))
		},
	},
	view: (h, model) =>
		h.section.attrs({ "aria-labelledby": "activity-title", ...sx(styles.root) }).children(
			h.header.attrs(sx(styles.head)).children(
				SidebarButton(h, { sidebarId: h.props.sidebarId, label: "Show bots" }),
				h.h1.attrs({ id: "activity-title", ...sx(styles.title) }).children("Activity"),
			),
			h.div.attrs(sx(styles.scroll)).children(h.div.attrs(sx(styles.body)).children(
				QueryView(h, h.queries.activity, {
					label: "Loading activity",
					copy: { Unreachable: "Couldn’t load the activity." },
					retry: ActivityPageMessage.ClickedRetry(),
					ready: ({ entries, scope }) => {
						const filters = activityFilters(entries)
						const shown = filterAudit(entries, filters, model.selected, model.query)
						return [h.p.key("lead").attrs(sx(styles.lead)).children(activityLead(scope)), AuditLog(h, {
							key: "log",
							props: {
								agentId: "bots-activity", label: "Activity", entries: shown, filters, selected: model.selected, query: model.query,
								search: { placeholder: "Search the activity" }, total: shown.length, exportFormats: ["csv"],
								emptyTitle: entries.length === 0 ? "Nothing yet" : "Nothing matches", emptyHint: entries.length === 0 ? "Turns and changes show here as they happen." : "Try fewer filters or other words.",
							},
							onEmit: only({
								RequestedFilters: ({ selected }) => ActivityPageMessage.ChangedFilters({ selected }),
								RequestedQuery: ({ query }) => ActivityPageMessage.ChangedQuery({ query }),
								RequestedExport: () => ActivityPageMessage.ClickedExport(),
							}),
						})]
					},
				}),
			)),
		),
})

export const ActivityPage = ActivityPageNoDeps.pipe(Component.provide(GetActivity.layer.pipe(Layer.provide(BotsLive))))
