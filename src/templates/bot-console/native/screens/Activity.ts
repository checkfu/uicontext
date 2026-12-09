import { AsyncResult } from "effect/reactivity"
import { Share } from "@effect/ui-native/kit/Share"
import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { auditToCsv, filterAudit } from "../../../../domain/Audit.ts"
import { Button } from "../../../../native/Button.ts"
import { only } from "../../../../Emit.ts"
import { AuditLog } from "../../../../native/AuditLog.ts"
import { Menu } from "../../../../native/Menu.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { activityFilters, activityLead } from "../../activity.ts"
import { GetActivity, ReloadActivity } from "../../queries/Activity.ts"

// The activity log on a phone: the browser's entries under a heading per day, narrowed by kind, who
// and outcome from one Filter menu. What was said in a chat is never here.

const ALL = "all"

const ActivityMessage = UiSchema.TaggedEnum({
	PickedFilter: { filter: Schema.String, value: Schema.String },
	PressedRetry: {},
	PressedShare: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingVertical: t.space.lg, gap: t.space.md },
	bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.md, paddingHorizontal: t.space.xl },
	tools: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	count: { ...t.type.meta, color: t.color.muted, flexShrink: 1 },
	mine: { ...t.type.meta, color: t.color.muted, paddingBottom: t.space.sm },
} as const))

export const ActivityScreen = Native.component({
	name: "ActivityScreen",
	props: Schema.Struct({}),
	model: Schema.Struct({ selected: Schema.Record(Schema.String, Schema.String) }),
	message: ActivityMessage,
	reads: { theme: themeSource },
	queries: { activity: { query: GetActivity, args: () => ({}) } },
}).make({
	init: () => ({ selected: {} }),
	update: {
		PickedFilter: ($, { filter, value }) => $.evolve({ selected: { ...$.model.selected, [filter]: value === ALL ? "" : value } }),
		PressedRetry: ($) => $.run(ReloadActivity.make({})),
		// a phone hands the filtered rows to the share sheet as CSV: Files, Mail, a spreadsheet app
		PressedShare: ($) => {
			if (!AsyncResult.isSuccess($.queries.activity)) return $.model
			const { entries } = $.queries.activity.value
			return $.run(Share.make({ title: "Bots activity", message: auditToCsv(filterAudit(entries, activityFilters(entries), $.model.selected)) }).pipe(Command.asNoop))
		},
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		return h.scroll.style(s.screen).contentContainerStyle(s.content).children(
			QueryView(h, h.queries.activity, {
				label: "Loading activity",
				retry: ActivityMessage.PressedRetry(),
				ready: ({ entries, scope }) => {
					const filters = activityFilters(entries)
					const shown = filterAudit(entries, filters, model.selected)
					const narrowed = Object.values(model.selected).some((v) => v !== "")
					return h.view.style({ gap: 0 }).children(
						scope === "mine" && h.text.style(s.mine).children(activityLead(scope)),
						h.view.style(s.bar).children(
							h.text.style(s.count).children(narrowed ? `${shown.length} of ${entries.length} entries` : `${entries.length} entries, newest first`),
							h.view.style(s.tools).children(
								shown.length > 0 && Button(h, { label: "Share CSV", size: "sm", emphasis: "ghost", onPress: ActivityMessage.PressedShare(), testID: "activity-share" }),
								Menu(h, {
									key: "filter",
									props: {
										label: narrowed ? "Filter, on" : "Filter", title: "Filter", icon: "filter", emphasis: "ghost", size: "sm",
										entries: filters.map((f) => ({
											_tag: "Radio" as const, group: f.id, label: f.label, value: model.selected[f.id] === undefined || model.selected[f.id] === "" ? ALL : model.selected[f.id]!,
											options: [{ value: ALL, label: f.id === "kind" ? "Every kind" : f.id === "actor" ? "Anyone" : "Any outcome" }, ...f.options],
										})),
									},
									onEmit: only({ RequestedPickRadio: ({ group, value }) => ActivityMessage.PickedFilter({ filter: group, value }) }),
								}),
							),
						),
						AuditLog(h, {
							label: "Activity", entries: shown, testID: "activity",
							emptyTitle: entries.length === 0 ? "Nothing yet" : "Nothing matches", emptyHint: entries.length === 0 ? "Turns and changes show here as they happen." : "Change the filter to see more.",
						}),
					)
				},
			}),
		)
	},
})
