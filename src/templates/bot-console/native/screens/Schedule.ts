import * as Native from "@effect/ui-native/Native"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { relativeTime } from "../../../../domain/Time.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { Switch } from "../../../../native/Switch.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { pressFeedback, themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { nextRunOf, routineLine, timeZone } from "../../domain/Bot.ts"
import { WatchBots, WatchRoutines } from "../../queries/WatchBots.ts"
import { ReloadBots } from "../../queries/ReloadBots.ts"
import { ChangeRoutine } from "../../writes.ts"
import { BotsRoute } from "../../routes.ts"

// Every routine on a phone, under the bot that runs it: when it runs, when it runs next, a switch
// to turn it off, and Run now. A refusal says why in a toast. A bot you can't change says why under
// its name and keeps its switches; Run now still works.

const ScheduleMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PressedRoutine: { bot: Schema.String, routine: Schema.String },
	ToggledRoutine: { routine: Schema.String, active: Schema.Boolean },
	PressedRunNow: { routine: Schema.String, name: Schema.String },
	Completed: { routine: Schema.String, ran: Schema.NullOr(Schema.String) },
	Failed: { routine: Schema.String, reason: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingBottom: t.space.xxl },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold, paddingHorizontal: t.space.xl, paddingTop: t.space.xl, paddingBottom: t.space.sm },
	row: { gap: t.space.sm, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel },
	top: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	name: { ...t.type.body, fontSize: t.font.lg, fontWeight: t.weight.medium, color: t.color.fg },
	open: { flex: 1, borderRadius: t.corner.control },
	pressed: { opacity: t.state.pressed },
	line: { ...t.type.body, color: t.color.muted },
	foot: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	next: { ...t.type.meta, color: t.color.faint, flex: 1 },
	locked: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.xl, paddingBottom: t.space.sm },
} as const))

export const ScheduleScreen = Native.component({
	name: "ScheduleScreen",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ busy: Schema.Array(Schema.String) }),
	message: ScheduleMessage,
	reads: { theme: themeSource },
	queries: {
		bots: { query: WatchBots, args: () => ({}) },
		routines: { query: WatchRoutines, args: () => ({}) },
	},
}).make({
	init: () => ({ busy: [] }),
	update: {
		PressedRetry: ($) => $.run(ReloadBots.make()),
		PressedRoutine: ($, { bot, routine }) => $.run(Router.push(BotsRoute, BotsRoute.Routine({ params: { bot, routine } })).pipe(Command.asNoop)),
		ToggledRoutine: ($, { routine, active }) => $.evolve({ busy: (b) => [...b, routine] }).run(
			ChangeRoutine.make({ routine, change: { _tag: "Active", active } }).pipe(Command.match({
				onSuccess: () => ScheduleMessage.Completed({ routine, ran: null }),
				onFailure: (e) => ScheduleMessage.Failed({ routine, reason: e.reason }),
			})),
		),
		PressedRunNow: ($, { routine, name }) => $.evolve({ busy: (b) => [...b, routine] }).run(
			ChangeRoutine.make({ routine, change: { _tag: "Run" } }).pipe(Command.match({
				onSuccess: () => ScheduleMessage.Completed({ routine, ran: name }),
				onFailure: (e) => ScheduleMessage.Failed({ routine, reason: e.reason }),
			})),
		),
		Completed: ($, { routine, ran }) => {
			const done = $.evolve({ busy: (b) => b.filter((x) => x !== routine) })
			return ran === null ? done : done.send(ToastProvider, showToast({ id: `ran:${routine}`, title: `Running ${ran}`, variant: "success" }))
		},
		Failed: ($, { routine, reason }) =>
			$.evolve({ busy: (b) => b.filter((x) => x !== routine) }).send(ToastProvider, showToast({ id: `refused:${routine}`, title: reason, variant: "danger" })),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const page = h.props.page
		if (!AsyncResult.isSuccess(h.queries.routines)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, h.queries.routines, { label: "Loading the schedule", fill: true, retry: ScheduleMessage.PressedRetry(), ready: () => null }))
		const bots = AsyncResult.getOrElse(h.queries.bots, () => [])
		const routines = AsyncResult.getOrElse(h.queries.routines, () => [])
		if (routines.length === 0) return h.view.style(s.screen).children(LargeTitle(h, page), EmptyState(h, { title: "No routines yet", hint: "Ask a bot to do something every day or every week." }))
		const format = { timeZone, locale: "en-US" }
		return h.scroll.style(s.screen).contentContainerStyle(s.content).pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			bots.flatMap((bot) => {
				const mine = routines.filter((r) => r.bot === bot.id)
				return mine.length === 0 ? [] : [
					h.text.key(`h-${bot.id}`).style(s.heading).prop("role", "heading").children(bot.paused ? `${bot.name} · Paused` : bot.name),
					bot.locked !== undefined && h.text.key(`locked-${bot.id}`).style(s.locked).children(bot.locked),
					...mine.map((r, i) => {
						const next = bot.paused ? undefined : nextRunOf(r, h.props.now)
						const busy = model.busy.includes(r.id)
						return h.view.key(r.id).style(s.row).prop("testID", `routine-${r.id}`).children(
							h.view.style(s.top).children(
								Pressable(h, { onPress: ScheduleMessage.PressedRoutine({ bot: bot.id, routine: r.id }), props: { ...pressFeedback(s.pressed) } })
									.style(s.open).prop("role", "link").prop("accessibilityHint", "Opens the routine").children(h.text.style(s.name).children(r.name)),
								Switch(h, { checked: r.active, ariaLabel: `${r.name} on`, disabled: busy || bot.paused || bot.locked !== undefined, onToggle: (active) => ScheduleMessage.ToggledRoutine({ routine: r.id, active }) }),
							),
							h.text.style(s.line).children(routineLine(r)),
							h.view.style(s.foot).children(
								h.text.style(s.next).children(next === undefined ? "Not scheduled" : `Next ${relativeTime(next, h.props.now, format)}`),
								Button(h, { label: "Run now", accessibilityLabel: `Run ${r.name} now`, size: "sm", emphasis: "outline", disabled: busy || bot.paused, onPress: ScheduleMessage.PressedRunNow({ routine: r.id, name: r.name }) }),
							),
							i < mine.length - 1 && RowSeparator(h),
						)
					}),
				]
			}),
		)
	},
})
