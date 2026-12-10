import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatTime, relativeTime } from "../../../../domain/Time.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { nextRunOf, timeZone } from "../../domain/Bot.ts"
import { WatchBots, WatchReports, WatchRoutines, WatchWaiting } from "../../queries/WatchBots.ts"
import { BotsRoute } from "../../routes.ts"
import { ReloadBots } from "../../queries/ReloadBots.ts"
import { Empty, Heading, Row } from "../Row.ts"

// What needs you today, on a phone: cards waiting on your OK, reports you haven't read, the bots at
// work, and what runs in the next day. Each row opens where you act on it.

const TodayMessage = UiSchema.TaggedEnum({ PressedRetry: {}, PressedRow: { route: BotsRoute } })

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingBottom: t.space.xxl },
	summary: { ...t.type.body, color: t.color.muted, paddingHorizontal: t.space.xl, paddingTop: t.space.lg },
} as const))

export const Today = Native.component({
	name: "Today",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: TodayMessage,
	reads: { theme: themeSource },
	queries: {
		bots: { query: WatchBots, args: () => ({}) },
		reports: { query: WatchReports, args: () => ({}) },
		routines: { query: WatchRoutines, args: () => ({}) },
		waiting: { query: WatchWaiting, args: () => ({}) },
	},
}).make({
	init: () => ({}),
	update: {
		PressedRetry: ($) => $.run(ReloadBots.make()),
		PressedRow: ($, { route }) => $.run(Router.push(BotsRoute, route).pipe(Command.asNoop)),
	},
	view: (h) => {
		const s = styles(themeOf(h))
		const { now } = h.props
		const loaded = AsyncResult.all([h.queries.bots, h.queries.waiting])
		if (!AsyncResult.isSuccess(loaded)) return h.view.style(s.screen).children(LargeTitle(h, h.props.page), QueryView(h, loaded, { label: "Loading today", fill: true, retry: TodayMessage.PressedRetry(), ready: () => null }))
		const format = { timeZone, locale: "en-US" }
		const bots = AsyncResult.getOrElse(h.queries.bots, () => [])
		const waiting = AsyncResult.getOrElse(h.queries.waiting, () => [])
		const botOf = (id: string) => bots.find((b) => b.id === id)
		const unread = AsyncResult.getOrElse(h.queries.reports, () => []).filter((r) => !r.read && botOf(r.bot) !== undefined).slice(0, 8)
		const working = bots.filter((b) => !b.paused && (b.state === "working" || b.state === "thinking") && b.activity !== undefined)
		const day = Date.parse(now) + 24 * 3_600_000
		const next = AsyncResult.getOrElse(h.queries.routines, () => [])
			.flatMap((routine) => {
				const bot = botOf(routine.bot)
				const at = bot === undefined || bot.paused ? undefined : nextRunOf(routine, now)
				return at === undefined || Date.parse(at) > day ? [] : [{ routine, bot, at }]
			})
			.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
		const parts = [
			waiting.length > 0 && `${waiting.length} ${waiting.length === 1 ? "needs" : "need"} your OK`,
			unread.length > 0 && `${unread.length} ${unread.length === 1 ? "report" : "reports"} to read`,
		].filter((p): p is string => p !== false)
		const open = (route: BotsRoute) => TodayMessage.PressedRow({ route })

		return h.scroll.style(s.screen).contentContainerStyle(s.content).pipe(pageScroll(h, h.props.page)).children(
			LargeTitle(h, h.props.page),
			h.text.key("summary").style(s.summary).children(`${formatTime(now, format, { weekday: "long", month: "long", day: "numeric" })} · ${parts.length === 0 ? "Nothing needs you" : parts.join(", ")}`),
			Heading(h, "h-input", "Needs input", waiting.length),
			...(waiting.length === 0 ? [Empty(h, "e-input", "Nothing needs your OK", "Bots ask here before they act.")] : waiting.map((w) => Row(h, {
				key: `w-${w.entry}`, bot: botOf(w.bot), title: w.title, line: `Needs input · ${botOf(w.bot)?.name ?? ""}`, when: relativeTime(w.at, now, format, "narrow"),
				onPress: open(BotsRoute.Bot({ params: { bot: w.bot } })), testID: `waiting-${w.entry}`,
			}))),
			Heading(h, "h-review", "Ready for review", unread.length),
			...(unread.length === 0 ? [Empty(h, "e-review", "Every report read", "New reports show here.")] : unread.map((r) => Row(h, {
				key: `r-${r.id}`, bot: botOf(r.bot), showState: false, title: r.title, line: `${botOf(r.bot)?.name ?? ""} · ${r.summary}`, when: relativeTime(r.at, now, format, "narrow"),
				onPress: open(BotsRoute.Report({ params: { bot: r.bot, report: r.id } })), testID: `report-${r.id}`,
			}))),
			...(working.length === 0 ? [] : [
				Heading(h, "h-working", "Working now"),
				...working.map((b) => Row(h, { key: `b-${b.id}`, bot: b, title: b.name, line: `${b.activity}…`, onPress: open(BotsRoute.Bot({ params: { bot: b.id } })) })),
			]),
			Heading(h, "h-next", "Up next", next.length),
			...(next.length === 0 ? [Empty(h, "e-next", "Nothing runs in the next day", "Routines show here before they run.")] : next.map(({ routine, bot, at }) => Row(h, {
				key: `n-${routine.id}-${at}`, bot, showState: false, title: routine.name, line: `${bot?.name ?? ""} · ${relativeTime(at, now, format)}`,
				when: formatTime(at, format, { hour: "numeric", minute: "2-digit" }),
				onPress: open(BotsRoute.Bot({ params: { bot: routine.bot } })),
			}))),
		)
	},
})
