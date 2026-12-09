import * as Native from "@effect/ui-native/Native"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatStamp, formatTime, relativeTime } from "../../../../domain/Time.ts"
import type { RunStatus } from "../../../../domain/Run.ts"
import { Badge } from "../../../../native/Badge.ts"
import { Button } from "../../../../native/Button.ts"
import { ConfirmDialog } from "../../../../native/Dialog.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { Switch } from "../../../../native/Switch.ts"
import { TextField } from "../../../../native/TextField.ts"
import { pressFeedback, themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { scheduleSentence } from "../../../../domain/Schedule.ts"
import { Icon } from "../../../../native/Icon.ts"
import type { Tone } from "../../../../variants.ts"
import { nextRunOf, type Routine, timeZone } from "../../domain/Bot.ts"
import { WatchBots, WatchRoutines } from "../../queries/WatchBots.ts"
import { BotsRoute } from "../../routes.ts"
import { ChangeRoutine, RoutineChange } from "../../writes.ts"

// One routine on a phone, as the browser's editor has it: an Active switch, Run now and Delete;
// its name, the instruction the bot follows, and when it runs as sentences ("Weekdays at 9:00 AM")
// with Add another. Edits are a draft until Save; Discard puts the saved routine back. Below, what
// its runs did, each opening its report.

const Draft = Schema.Struct({ name: Schema.String, instruction: Schema.String, schedules: Schema.Array(Schema.String) })
type Draft = typeof Draft.Type

const Message = UiSchema.TaggedEnum({
	Edited: { draft: Draft },
	Discarded: {},
	Requested: { change: RoutineChange },
	AskedDelete: { open: Schema.Boolean },
	Done: { change: Schema.String },
	Refused: { reason: Schema.String },
	PressedRun: { report: Schema.String },
})

const statusOf: Record<RunStatus, readonly [string, Tone]> = {
	succeeded: ["Done", "success"], failed: ["Failed", "danger"], running: ["Running", "info"], waiting: ["Waiting on you", "warning"],
	queued: ["Queued", "neutral"], stopped: ["Stopped", "neutral"], skipped: ["Skipped", "neutral"], refused: ["Refused", "warning"],
}

/** When a run happened: the time today, else the day and the time ("Friday, 9:00 AM"). */
const runWhen = (at: string, now: string) => {
	const day = formatStamp(at, now, { timeZone, locale: "en-US" })
	return day.includes(":") ? day : `${day}, ${formatTime(at, { locale: "en-US", timeZone }, { timeStyle: "short" })}`
}

const savedOf = (r: Routine): Draft => ({ name: r.name, instruction: r.instruction, schedules: r.schedules.map((s) => scheduleSentence(s)) })
const same = (a: Draft, b: Draft) => a.name === b.name && a.instruction === b.instruction && a.schedules.join("\n") === b.schedules.join("\n")

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, gap: t.space.lg, paddingBottom: t.space.xxl },
	card: { gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	top: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	title: { ...t.type.cardTitle, color: t.color.fg, flex: 1 },
	next: { ...t.type.meta, color: t.color.muted },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	heading: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.muted },
	when: { flexDirection: "row", alignItems: "flex-end", gap: t.space.sm },
	grow: { flex: 1 },
	save: { flexDirection: "row", justifyContent: "flex-end", gap: t.space.sm },
	error: { ...t.type.meta, color: t.color.danger },
	note: { ...t.type.meta, color: t.color.muted },
	runs: { borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	run: { flexDirection: "row", alignItems: "center", gap: t.space.md, paddingHorizontal: t.space.lg, paddingVertical: t.space.md, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	first: { borderTopWidth: 0 },
	runText: { flex: 1, gap: 2 },
	runAt: { ...t.type.body, color: t.color.fg },
	reason: { ...t.type.meta, color: t.color.muted },
	pressed: { backgroundColor: t.color.selected },
} as const))

export const RoutineScreen = Native.component({
	name: "RoutineScreen",
	props: Schema.Struct({ bot: Schema.String, routine: Schema.String, now: Schema.String }),
	model: Schema.Struct({ draft: Schema.NullOr(Draft), busy: Schema.NullOr(Schema.String), refusal: Schema.NullOr(Schema.String), deleting: Schema.Boolean }),
	message: Message,
	reads: { theme: themeSource },
	queries: {
		bots: { query: WatchBots, args: () => ({}) },
		routines: { query: WatchRoutines, args: () => ({}) },
	},
}).make({
	init: () => ({ draft: null, busy: null, refusal: null, deleting: false }),
	update: {
		Edited: ($, { draft }) => $.evolve({ draft, refusal: null }),
		Discarded: ($) => $.evolve({ draft: null, refusal: null }),
		Requested: ($, { change: c }) => {
			return $.model.busy !== null ? $.model : $.evolve({ busy: c._tag, refusal: null, deleting: false }).run(ChangeRoutine.make({ routine: $.props.routine, change: c }).pipe(Command.match({
				onSuccess: () => Message.Done({ change: c._tag }),
				onFailure: (e) => Message.Refused({ reason: e.reason }),
			})))
		},
		AskedDelete: ($, { open }) => $.evolve({ deleting: open }),
		Done: ($, { change }) => {
			const done = $.evolve({ busy: null, ...(change === "Save" ? { draft: null } : {}) })
			return change === "Run" ? done.send(ToastProvider, showToast({ id: `ran:${$.props.routine}`, title: "Running now", variant: "success" }))
				: change === "Delete" ? done.run(Router.Back.make().pipe(Command.asNoop))
				: done
		},
		Refused: ($, { reason }) => $.evolve({ busy: null, refusal: reason }),
		PressedRun: ($, { report }) => $.run(Router.push(BotsRoute, BotsRoute.Report({ params: { bot: $.props.bot, report } })).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		if (!AsyncResult.isSuccess(h.queries.routines)) return h.view.style(s.screen).children(QueryView(h, h.queries.routines, { label: "Loading the routine", fill: true, ready: () => null }))
		const routine = AsyncResult.getOrElse(h.queries.routines, () => []).find((r) => r.id === h.props.routine)
		if (routine === undefined) return h.view.style(s.screen).children(EmptyState(h, { title: "This routine was deleted", hint: "Its bot keeps the reports it wrote." }))
		const bot = AsyncResult.getOrElse(h.queries.bots, () => []).find((b) => b.id === routine.bot)
		const locked = bot?.locked
		const saved = savedOf(routine)
		const draft = model.draft ?? saved
		const dirty = !same(draft, saved)
		const edit = (next: Partial<Draft>) => Message.Edited({ draft: { ...draft, ...next } })
		const ask = (change: typeof RoutineChange.Type) => Message.Requested({ change })
		const next = bot?.paused === true ? undefined : nextRunOf(routine, h.props.now)
		const format = { timeZone, locale: "en-US" }
		return h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(
			h.view.style(s.card).children(
				h.view.style(s.top).children(
					h.text.style(s.title).prop("role", "heading").children(routine.name),
					Switch(h, { checked: routine.active, ariaLabel: `${routine.name} on`, disabled: model.busy !== null || locked !== undefined || bot?.paused === true, onToggle: (active) => ask({ _tag: "Active", active }) }),
				),
				h.text.style(s.next).children(bot?.paused === true ? `${bot.name} is paused, so it doesn't run.` : !routine.active ? "Off. It runs only when you run it." : next === undefined ? "No schedule. It runs when you run it." : `Runs next ${relativeTime(next, h.props.now, format)}.`),
				locked !== undefined && h.text.style(s.note).children(locked),
				h.view.style(s.actions).children(
					Button(h, { label: "Run now", size: "sm", emphasis: "outline", busy: model.busy === "Run", busyLabel: "Starting…", onPress: ask({ _tag: "Run" }), testID: "routine-run" }),
					locked === undefined && Button(h, { label: "Delete", size: "sm", emphasis: "ghost", tone: "danger", onPress: Message.AskedDelete({ open: true }) }),
				),
			),
			model.refusal !== null && !dirty && h.text.style(s.error).prop("role", "alert").children(model.refusal),
			locked === undefined && h.view.style(s.card).children(
				TextField(h, { key: "name", label: "Name", value: draft.name, onChange: (name) => edit({ name }) }),
				TextField(h, { key: "instruction", label: "What it does", value: draft.instruction, multiline: true, onChange: (instruction) => edit({ instruction }) }),
				h.text.style(s.heading).prop("role", "heading").children("When it runs"),
				...draft.schedules.map((sentence, i) => h.view.key(`when-${i}`).style(s.when).children(
					h.view.style(s.grow).children(TextField(h, {
						key: `when-${i}`, label: `Schedule ${i + 1}`, hideLabel: true, value: sentence, placeholder: "Weekdays at 9:00 AM",
						onChange: (text) => edit({ schedules: draft.schedules.map((x, j) => (j === i ? text : x)) }),
					})),
					Button(h, { label: `Remove schedule ${i + 1}`, icon: Icon(h, "close", { size: 16, color: themeOf(h).color.muted }), iconOnly: true, size: "sm", emphasis: "ghost", onPress: edit({ schedules: draft.schedules.filter((_, j) => j !== i) }) }),
				)),
				Button(h, { label: draft.schedules.length === 0 ? "Add a schedule" : "Add another", size: "sm", emphasis: "ghost", onPress: edit({ schedules: [...draft.schedules, ""] }) }),
				dirty && model.refusal !== null && h.text.style(s.error).prop("role", "alert").children(model.refusal),
				dirty && h.view.style(s.save).children(
					Button(h, { label: "Discard", size: "sm", emphasis: "ghost", onPress: Message.Discarded() }),
					Button(h, { label: "Save", size: "sm", tone: "accent", busy: model.busy === "Save", busyLabel: "Saving…", onPress: ask({ _tag: "Save", ...draft }), testID: "routine-save" }),
				),
			),
			routine.webhook !== undefined && h.text.style(s.note).children(`Another app can run it too. ${routine.webhook.lastCalledAt === undefined ? "It hasn't called yet." : `Last called ${relativeTime(routine.webhook.lastCalledAt, h.props.now, format)}.`}`),
			h.text.style(s.heading).prop("role", "heading").children("Runs"),
			routine.runs.length === 0
				? h.text.style(s.note).children("No runs yet. Run it now to see what it does.")
				: h.view.style(s.runs).children(routine.runs.slice(0, 20).map((run, i) => {
					const [word, tone] = statusOf[run.status]
					const body = [
						h.view.style(s.runText).children(
							h.text.style(s.runAt).children(runWhen(run.at, h.props.now)),
							run.reason !== undefined && h.text.style(s.reason).children(run.reason),
						),
						Badge(h, { label: word, tone, size: "sm" }),
					]
					return run.report === undefined
						? h.view.key(run.id).style({ ...s.run, ...(i === 0 ? s.first : {}) }).children(body)
						: Pressable(h, { onPress: Message.PressedRun({ report: run.report }), props: { ...pressFeedback(s.pressed) } })
							.key(run.id).style({ ...s.run, ...(i === 0 ? s.first : {}) }).prop("role", "link").prop("accessibilityHint", "Opens its report").children(body)
				})),
			ConfirmDialog(h, {
				key: "delete", open: model.deleting, title: `Delete ${routine.name}?`, description: "It stops running. Its past reports stay.",
				confirmLabel: "Delete routine", onCancel: Message.AskedDelete({ open: false }), onConfirm: ask({ _tag: "Delete" }),
			}),
		)
	},
})
