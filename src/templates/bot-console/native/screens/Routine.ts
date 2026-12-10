import * as Native from "@effect/ui-native/Native"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { Command, Router, UiSchema } from "effect/ui"
import { Redacted, Schema } from "effect"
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
import { ScreenActions } from "../../../../native/BarActions.ts"
import { pressFeedback, type Theme, themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { scheduleSentence } from "../../../../domain/Schedule.ts"
import { Icon } from "../../../../native/Icon.ts"
import type { Tone } from "../../../../variants.ts"
import { eventAppName, eventApps, nextRunOf, type Routine, timeZone } from "../../domain/Bot.ts"
import { Menu } from "../../../../native/Menu.ts"
import { CopyButton } from "../../../../native/CopyButton.ts"
import { only } from "../../../../Emit.ts"
import { WatchBots, WatchRoutines } from "../../queries/WatchBots.ts"
import { BotsRoute } from "../../routes.ts"
import { AppEventChange, ChangeAppEvent, ChangeRoutine, ChangeWebhook, RoutineChange } from "../../writes.ts"

// One routine on a phone, as the browser's editor has it: an Active switch, Run now and Delete;
// its name, the instruction the bot follows, and when it runs as sentences ("Weekdays at 9:00 AM")
// with Add another. Edits are a draft until Save; Discard puts the saved routine back. Below, what
// its runs did, each opening its report.

const Draft = Schema.Struct({ name: Schema.String, instruction: Schema.String, schedules: Schema.Array(Schema.String) })
type Draft = typeof Draft.Type

/** A change to what starts the routine besides its schedule: its webhook, or an app's events. */
const TriggerChange = Schema.Union([
	Schema.TaggedStruct("Webhook", { change: Schema.Literals(["Create", "Rotate", "Remove"]) }),
	Schema.TaggedStruct("Events", { change: AppEventChange }),
])
type TriggerChange = typeof TriggerChange.Type

/** A key or secret just made, shown until Done. */
const Shown = Schema.Struct({ label: Schema.String, value: Schema.Redacted(Schema.String), hint: Schema.String })

const triggerBusy = (c: TriggerChange) => (c._tag === "Webhook" ? `webhook:${c.change}` : `events:${c.change._tag}`)

const Message = UiSchema.TaggedEnum({
	/** `confirm` when the change stops a key or secret in use */
	AskedTrigger: { change: TriggerChange, confirm: Schema.Boolean },
	ConfirmedTrigger: {},
	CancelledTrigger: {},
	ChangedTrigger: { change: TriggerChange, made: Schema.NullOr(Schema.Struct({ url: Schema.String, key: Schema.Redacted(Schema.String) })) },
	DoneShown: {},
	Edited: { draft: Draft },
	Discarded: {},
	PressedSave: {},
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

/** How far a routine scrolls before its name, in the card at the top, is under the bar: the bar's title shows from there. */
export const routineTitlePast = (t: Theme) => t.space.xl + t.space.lg + Math.max(t.type.cardTitle.lineHeight, 31)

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
	error: { ...t.type.meta, color: t.color.danger },
	note: { ...t.type.meta, color: t.color.muted },
	runs: { borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	run: { flexDirection: "row", alignItems: "center", gap: t.space.md, paddingHorizontal: t.space.lg, paddingVertical: t.space.md, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	first: { borderTopWidth: 0 },
	runText: { flex: 1, gap: t.space.xxs },
	runAt: { ...t.type.body, color: t.color.fg },
	reason: { ...t.type.meta, color: t.color.muted },
	pressed: { backgroundColor: t.color.selected },
	trigger: { gap: t.space.sm },
	triggerNext: { paddingTop: t.space.md, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	triggerName: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg },
	address: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	url: { ...t.type.code, fontSize: t.font.xs, flex: 1, minWidth: 0, paddingHorizontal: t.space.sm, paddingVertical: t.space.xs, borderRadius: t.corner.control, backgroundColor: t.color.raised, color: t.color.fg },
	shown: { gap: t.space.sm, padding: t.space.md, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.warning, backgroundColor: t.color.raised },
} as const))

/** Makes, replaces or removes a webhook key or an app's signing secret. */
const triggerCommand = (routine: string, change: TriggerChange) => {
	const done = (made: { readonly url: string; readonly key: Redacted.Redacted<string> } | null) => Message.ChangedTrigger({ change, made })
	const failed = (e: { readonly reason: string }) => Message.Refused({ reason: e.reason })
	return change._tag === "Webhook"
		? ChangeWebhook.make({ routine, change: change.change }).pipe(Command.match({ onSuccess: done, onFailure: failed }))
		: ChangeAppEvent.make({ routine, change: change.change }).pipe(Command.match({ onSuccess: done, onFailure: failed }))
}

export const RoutineScreen = Native.component({
	name: "RoutineScreen",
	props: Schema.Struct({ bot: Schema.String, routine: Schema.String, now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({
		draft: Schema.NullOr(Draft), busy: Schema.NullOr(Schema.String), refusal: Schema.NullOr(Schema.String), deleting: Schema.Boolean,
		/** a change that stops a key or secret, waiting for an OK */
		confirming: Schema.NullOr(TriggerChange),
		shown: Schema.NullOr(Shown),
	}),
	message: Message,
	reads: {
		theme: themeSource,
		// an edit puts Discard and Save in the app's bar
		bar: {
			provider: ScreenActions,
			optional: true,
			report: (model) => (model.draft === null ? [] : [{ id: "discard", label: "Discard" }, { id: "save", label: "Save", tone: "primary" as const, disabled: model.busy !== null }]),
			onChange: ({ pressed }) => (pressed?.action === "save" ? Message.PressedSave() : pressed?.action === "discard" ? Message.Discarded() : undefined),
		},
	},
	queries: {
		bots: { query: WatchBots, args: () => ({}) },
		routines: { query: WatchRoutines, args: () => ({}) },
	},
	// a key never outlives the screen that showed it
	restore: (model) => ({ ...model, busy: null, confirming: null, shown: null }),
}).make({
	init: () => ({ draft: null, busy: null, refusal: null, deleting: false, confirming: null, shown: null }),
	update: {
		Edited: ($, { draft }) => $.evolve({ draft, refusal: null }),
		Discarded: ($) => $.evolve({ draft: null, refusal: null }),
		PressedSave: ($) => {
			const draft = $.model.draft
			if (draft === null || $.model.busy !== null) return $.model
			const c = { _tag: "Save" as const, ...draft }
			return $.evolve({ busy: c._tag, refusal: null, deleting: false }).run(ChangeRoutine.make({ routine: $.props.routine, change: c }).pipe(Command.match({
				onSuccess: () => Message.Done({ change: c._tag }),
				onFailure: (e) => Message.Refused({ reason: e.reason }),
			})))
		},
		Requested: ($, { change: c }) => {
			return $.model.busy !== null ? $.model : $.evolve({ busy: c._tag, refusal: null, deleting: false }).run(ChangeRoutine.make({ routine: $.props.routine, change: c }).pipe(Command.match({
				onSuccess: () => Message.Done({ change: c._tag }),
				onFailure: (e) => Message.Refused({ reason: e.reason }),
			})))
		},
		AskedDelete: ($, { open }) => $.evolve({ deleting: open }),
		AskedTrigger: ($, { change, confirm }) =>
			$.model.busy !== null ? $.model
				: confirm ? $.evolve({ confirming: change })
				: $.evolve({ busy: triggerBusy(change), confirming: null, shown: null, refusal: null }).run(triggerCommand($.props.routine, change)),
		ConfirmedTrigger: ($) => {
			const change = $.model.confirming
			return change === null ? $.model : $.evolve({ busy: triggerBusy(change), confirming: null, shown: null, refusal: null }).run(triggerCommand($.props.routine, change))
		},
		CancelledTrigger: ($) => $.evolve({ confirming: null }),
		ChangedTrigger: ($, { change, made }) => $.evolve({
			busy: null,
			shown: made === null ? null : change._tag === "Webhook"
				? { label: "Webhook key", value: made.key, hint: "Send it in an X-Webhook-Key header with each POST. It isn't shown again." }
				: { label: "Signing secret", value: made.key, hint: "Give the app this secret with the event address. It isn't shown again." },
		}),
		DoneShown: ($) => $.evolve({ shown: null }),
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
		const events = routine.appEvent
		const confirming = model.confirming
		const confirmWords = confirming === null ? null
			: confirming._tag === "Webhook"
				? confirming.change === "Remove"
					? { title: "Remove the webhook?", description: "Apps that call its address stop running this routine.", confirm: "Remove webhook" }
					: { title: "Make a new key?", description: "The old key stops working at once.", confirm: "Make new key" }
				: confirming.change._tag === "Stop"
					? { title: `Stop running on ${events === undefined ? "app" : eventAppName(events.app)} events?`, description: "Its events stop running this routine.", confirm: "Stop" }
					: confirming.change._tag === "Rotate"
						? { title: "Make a new secret?", description: "The old secret stops working at once.", confirm: "Make new secret" }
						: { title: `Switch to ${eventAppName(confirming.change.app)}?`, description: "The old app's secret stops working at once.", confirm: "Switch app" }
		// the bar's title, the routine's name, fades in once this one is under the bar
		return h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").pipe(pageScroll(h, h.props.page)).children(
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
				TextField(h, { key: "name", label: "Name", value: draft.name, onChange: (name) => edit({ name }), testID: "routine-name" }),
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
			),
			locked === undefined && h.view.style(s.card).prop("testID", "routine-triggers").children(
				h.text.style(s.heading).prop("role", "heading").children("Also started by"),
				// its webhook: another app calls an address with a key
				h.view.style(s.trigger).children(
					h.text.style(s.triggerName).children("Webhook"),
					h.text.style(s.note).children(routine.webhook === undefined
						? "Let another app run it by calling an address, such as when a form is sent."
						: `Made ${relativeTime(routine.webhook.madeAt, h.props.now, format)}. ${routine.webhook.lastCalledAt === undefined ? "Not called yet." : `Last called ${relativeTime(routine.webhook.lastCalledAt, h.props.now, format)}.`}`),
					routine.webhook !== undefined && h.view.style(s.address).children(
						h.text.style(s.url).prop("selectable", true).prop("numberOfLines", 2).children(routine.webhook.url),
						CopyButton(h, { key: "copy-hook", props: { value: routine.webhook.url, label: "Copy address", accessibleName: "Copy the webhook address", emphasis: "ghost", iconOnly: true } }),
					),
					h.view.style(s.actions).children(...(routine.webhook === undefined
						? [Button(h, { label: "Add webhook", size: "sm", emphasis: "outline", busy: model.busy === "webhook:Create", busyLabel: "Adding…", onPress: Message.AskedTrigger({ change: { _tag: "Webhook", change: "Create" }, confirm: false }), testID: "webhook-add" })]
						: [
							Button(h, { label: "New key", size: "sm", emphasis: "outline", busy: model.busy === "webhook:Rotate", busyLabel: "Making a key…", onPress: Message.AskedTrigger({ change: { _tag: "Webhook", change: "Rotate" }, confirm: true }), testID: "webhook-rotate" }),
							Button(h, { label: "Remove", size: "sm", emphasis: "ghost", tone: "danger", busy: model.busy === "webhook:Remove", busyLabel: "Removing…", onPress: Message.AskedTrigger({ change: { _tag: "Webhook", change: "Remove" }, confirm: true }) }),
						])),
				),
				// an app's events: it signs what it sends with a secret
				h.view.style({ ...s.trigger, ...s.triggerNext }).children(
					h.text.style(s.triggerName).children("App events"),
					h.text.style(s.note).children(events === undefined
						? "Run it when another app has news, such as a new issue, an error or an incident."
						: `Runs when ${eventApps.find((a) => a.app === events.app)?.sends ?? "it sends an event"} in ${eventAppName(events.app)}. ${events.lastEventAt === undefined ? "No events yet." : `Last event ${relativeTime(events.lastEventAt, h.props.now, format)}.`}`),
					events !== undefined && h.view.style(s.address).children(
						h.text.style(s.url).prop("selectable", true).prop("numberOfLines", 2).children(events.url),
						CopyButton(h, { key: "copy-events", props: { value: events.url, label: "Copy address", accessibleName: "Copy the event address", emphasis: "ghost", iconOnly: true } }),
					),
					h.view.style(s.actions).children(
						Menu(h, {
							key: "apps",
							props: {
								label: events === undefined ? "Run on app events" : "Switch app", size: "sm", emphasis: events === undefined ? "outline" : "ghost",
								disabled: model.busy !== null,
								entries: eventApps.map((a) => ({ _tag: "Item" as const, value: a.app, label: a.name, description: `When ${a.sends}`, disabled: a.app === events?.app })),
							},
							onEmit: only({
								RequestedPick: ({ value }) =>
									Message.AskedTrigger({ change: { _tag: "Events", change: { _tag: "Listen", app: eventApps.find((a) => a.app === value)?.app ?? "app" } }, confirm: events !== undefined }),
							}),
						}),
						events !== undefined && Button(h, { label: "New secret", size: "sm", emphasis: "outline", busy: model.busy === "events:Rotate", busyLabel: "Making a secret…", onPress: Message.AskedTrigger({ change: { _tag: "Events", change: { _tag: "Rotate" } }, confirm: true }), testID: "events-rotate" }),
						events !== undefined && Button(h, { label: "Stop", size: "sm", emphasis: "ghost", tone: "danger", busy: model.busy === "events:Stop", busyLabel: "Stopping…", onPress: Message.AskedTrigger({ change: { _tag: "Events", change: { _tag: "Stop" } }, confirm: true }) }),
					),
				),
				model.shown !== null && h.view.style(s.shown).prop("accessibilityLiveRegion", "polite").children(
					h.text.style(s.triggerName).children(model.shown.label),
					h.view.style(s.address).children(
						h.text.style(s.url).prop("selectable", true).prop("testID", "shown-secret").children(Redacted.value(model.shown.value)),
						CopyButton(h, { key: "copy-shown", props: { value: Redacted.value(model.shown.value), label: "Copy", accessibleName: `Copy the ${model.shown.label.toLowerCase()}` } }),
					),
					h.text.style(s.note).children(model.shown.hint),
					Button(h, { label: "Done", size: "sm", emphasis: "ghost", onPress: Message.DoneShown(), testID: "shown-done" }),
				),
			),
			h.text.style(s.heading).prop("role", "heading").children("Runs"),
			routine.runs.length === 0
				? EmptyState(h, { title: "No runs yet", hint: "Run it now to see what it does.", density: "compact" })
				: h.view.style(s.runs).children(routine.runs.slice(0, 20).map((run, i) => {
					const [word, tone] = statusOf[run.status]
					const body = [
						h.view.style(s.runText).children(
							h.text.style(s.runAt).children(runWhen(run.at, h.props.now)),
							(run.reason ?? run.startedBy) !== undefined && h.text.style(s.reason).children(run.reason ?? run.startedBy ?? ""),
						),
						Badge(h, { label: word, tone, size: "sm" }),
					]
					return run.report === undefined
						? h.view.key(run.id).style({ ...s.run, ...(i === 0 ? s.first : {}) }).children(body)
						: Pressable(h, { onPress: Message.PressedRun({ report: run.report }), props: { ...pressFeedback(s.pressed) } })
							.key(run.id).style({ ...s.run, ...(i === 0 ? s.first : {}) }).prop("role", "link").prop("accessibilityHint", "Opens its report").children(body)
				})),
			ConfirmDialog(h, {
				key: "trigger", open: confirmWords !== null, title: confirmWords?.title ?? "", description: confirmWords?.description ?? "",
				confirmLabel: confirmWords?.confirm ?? "", onCancel: Message.CancelledTrigger(), onConfirm: Message.ConfirmedTrigger(),
			}),
			ConfirmDialog(h, {
				key: "delete", open: model.deleting, title: `Delete ${routine.name}?`, description: "It stops running. Its past reports stay.",
				confirmLabel: "Delete routine", onCancel: Message.AskedDelete({ open: false }), onConfirm: ask({ _tag: "Delete" }),
			}),
		)
	},
})
