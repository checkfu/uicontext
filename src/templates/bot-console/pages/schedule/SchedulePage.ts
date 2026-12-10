import { Command, Component, UiSchema } from "effect/ui"
import { EmptyState } from "../../../../States.ts"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import * as Agent_ from "../../../../agent/Agent.ts"
import { formatTime, relativeTime } from "../../../../domain/Time.ts"
import { SidebarButton } from "../../../../AppShell.ts"
import { PersonaAvatar } from "../../../../Persona.ts"
import { nextRun } from "../../../../ScheduledTasks.ts"
import { Switch } from "../../../../Switch.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, motion, space, stroke, density, weight, state } from "../../../../tokens.stylex.ts"
import { FrameIcon } from "../../../../AppFrame.ts"
import { fill } from "../../components/tint.ts"
import { Bot, nextRunOf, Routine, routineLine, type Run, timeZone } from "../../domain/Bot.ts"
import { reportHref, routineHref } from "../../routes.ts"
import { Bots, BotsLive } from "../../services/Bots.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/routines`: when every bot works on its own. Today is a strip of the day with each run in its
// bot's color and a line for now, then the day as a list: what ran (open its report), what failed and
// why, and what's next. Below, every routine by how often it runs, with its last runs as a row of
// marks, a switch to turn it off, and Run now.

export const SchedulePageMessage = UiSchema.TaggedEnum({
	ToggledRoutine: { routine: Schema.String, active: Schema.Boolean },
	ClickedRunNow: { routine: Schema.String },
	CompletedChangeRoutine: { routine: Schema.String, reason: Schema.NullOr(Schema.String) },
})

export class ChangeScheduled extends Command.Service<ChangeScheduled>()("bot-console/ChangeScheduled", {
	args: { routine: Schema.String, change: Schema.Literals(["on", "off", "run"]) },
	success: SchedulePageMessage,
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ routine, change }) =>
		(change === "run" ? bots.runRoutine(routine) : bots.setRoutineActive(routine, change === "on")).pipe(Effect.match({
			onSuccess: () => SchedulePageMessage.CompletedChangeRoutine({ routine, reason: null }),
			onFailure: ({ reason }) => SchedulePageMessage.CompletedChangeRoutine({ routine, reason }),
		}))))
}

const fine = "@media (hover: hover) and (pointer: fine)"
const phone = "@container schedule (max-width: 639px)"

const styles = stylex.create({
	root: { containerName: "schedule", containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, height: "100%", backgroundColor: color.panel },
	head: { display: "flex", alignItems: "center", gap: space.sm, flexShrink: 0, minHeight: density.header, paddingInline: { default: space.xxl, [phone]: space.sm },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	title: { margin: 0, flexGrow: 1, fontSize: font.sm, fontWeight: weight.medium },
	scroll: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	page: { display: "flex", flexDirection: "column", gap: 40, width: "100%", maxWidth: 880, marginInline: "auto", boxSizing: "border-box", padding: { default: space.xxl, [phone]: space.lg } },
	section: { display: "flex", flexDirection: "column", gap: space.md },
	heading: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.md, margin: 0, fontSize: font.lg, fontWeight: weight.semibold },
	sub: { color: color.muted, fontSize: font.sm, fontWeight: weight.regular },
	// the day as a strip: hours along it, a mark per run, a line for now
	strip: { position: "relative", height: 56, borderRadius: corner.card, backgroundColor: color.raised, overflow: "hidden" },
	hour: { position: "absolute", insetBlock: 0, width: 1, backgroundColor: color.line },
	hourLabel: { position: "absolute", insetBlockEnd: 4, color: color.faint, fontSize: font.xxs, fontVariantNumeric: "tabular-nums", transform: "translateX(4px)" },
	mark: { position: "absolute", insetBlockStart: 10, width: 10, height: 22, marginInlineStart: -5, borderRadius: `calc(${corner.tag} - 3px)` },
	markUpcoming: { opacity: 0.35 },
	markFailed: { outlineWidth: 2, outlineStyle: "solid", outlineColor: color.danger },
	now: { position: "absolute", insetBlock: 0, width: 2, marginInlineStart: -1, backgroundColor: color.danger },
	at: (start: string) => ({ insetInlineStart: start }),
	agenda: { display: "flex", flexDirection: "column", gap: 1, margin: 0, padding: 0, listStyle: "none" },
	slot: { display: "flex", alignItems: "center", gap: space.lg, minWidth: 0, paddingBlock: space.sm, paddingInline: space.md, borderRadius: corner.card, color: color.fg, textDecoration: "none",
		backgroundColor: { default: "transparent", [fine]: { default: "transparent", ":hover": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})` },
	time: { flexShrink: 0, width: 72, fontSize: font.sm, fontWeight: weight.medium, fontVariantNumeric: "tabular-nums" },
	slotText: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 0, flexGrow: 1 },
	slotTitle: { fontSize: font.base, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	slotMeta: { color: color.muted, fontSize: font.sm, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	chip: { flexShrink: 0, display: "inline-flex", alignItems: "center", gap: space.xs, minHeight: 22, paddingInline: space.md, borderRadius: corner.pill, fontSize: font.xs, fontWeight: weight.medium, backgroundColor: color.selected },
	done: { color: color.success },
	failed: { color: color.danger },
	running: { color: color.info },
	next: { color: color.muted },
	group: { display: "flex", flexDirection: "column", gap: space.xs },
	groupTitle: { margin: 0, paddingInline: space.md, color: color.muted, fontSize: font.sm, fontWeight: weight.medium },
	rows: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none", borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line },
	row: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr) auto auto auto", [phone]: "minmax(0, 1fr) auto" }, alignItems: "center", gap: space.lg, padding: space.lg,
		borderTopWidth: { default: 1, ":first-child": 0 }, borderTopStyle: "solid", borderTopColor: color.line },
	who: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0, color: color.fg, textDecoration: "none", borderRadius: corner.control,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` } },
	whoText: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 0 },
	history: { display: { default: "flex", [phone]: "none" }, gap: 3, alignItems: "center" },
	tick: { width: 8, height: 18, borderRadius: `calc(${corner.tag} - 4px)`, backgroundColor: color.selected },
	tickOk: { backgroundColor: color.success },
	tickBad: { backgroundColor: color.danger },
	tickSkip: { backgroundColor: color.lineStrong },
	nextAt: { display: { default: "block", [phone]: "none" }, minWidth: 96, color: color.muted, fontSize: font.xs, fontVariantNumeric: "tabular-nums", textAlign: "end" },
	controls: { display: "flex", alignItems: "center", gap: space.md, justifySelf: "end" },
	run: {
		display: "inline-flex", alignItems: "center", gap: space.xs, minHeight: { default: 30, "@media (pointer: coarse)": density.control }, paddingInline: space.md, borderRadius: corner.pill,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: { default: color.panel, [fine]: { default: color.panel, ":hover": color.hover } },
		color: color.fg, fontFamily: "inherit", fontSize: font.xs, fontWeight: weight.medium, cursor: "pointer", whiteSpace: "nowrap",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, opacity: { default: 1, ":disabled": state.disabled },
		transitionProperty: "transform", transitionDuration: motion.fast, transform: { default: "none", ":active": `scale(${motion.press})` },
	},
	error: { margin: 0, gridColumnStart: "1", gridColumnEnd: "-1", color: color.danger, fontSize: font.sm },
})

const SchedulePageProps = Schema.Struct({ bots: Schema.Array(Bot), routines: Schema.Array(Routine), now: Schema.String, sidebarId: Schema.String })
type SchedulePageProps = typeof SchedulePageProps.Type
const SchedulePageModel = Schema.Struct({
	/** routines with a change in flight */
	busy: Schema.Array(Schema.String),
	refusals: Schema.Record(Schema.String, Schema.String),
})

const PageAgent = Agent_.contract({
	component: "SchedulePage",
	message: SchedulePageMessage,
	id: () => "bot-console-schedule",
	label: () => "Routines",
	snapshot: {
		schema: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, bot: Schema.String, schedule: Schema.String })),
		from: (_model: typeof SchedulePageModel.Type, props: SchedulePageProps) => props.routines.map((r) => ({ id: r.id, name: r.name, bot: r.bot, schedule: routineLine(r) })),
	},
	actions: {
		ClickedRunNow: { description: "Run a routine now, by its id" },
		ToggledRoutine: { description: "Turn a routine on or off, by its id" },
	},
})

const dayOf = (iso: string) => formatTime(iso, { timeZone, locale: "en-CA" }, { year: "numeric", month: "2-digit", day: "2-digit" })
/** How far through its day an instant is, from 0 to 1. */
const through = (iso: string) => {
	const [hour = 0, minute = 0] = formatTime(iso, { timeZone, locale: "en-GB" }, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).split(":").map(Number)
	return (hour * 60 + minute) / 1440
}
const percent = (n: number) => `${(n * 100).toFixed(2)}%`

type Slot = { readonly key: string; readonly at: string; readonly routine: Routine; readonly bot: Bot; readonly run: Run | undefined }

const cadenceOfRoutine = (r: Routine) =>
	r.schedules.some((s) => s.repeat === "daily" || s.repeat === "weekdays") ? "Daily" : r.schedules.some((s) => s.repeat === "weekly") ? "Every week" : "Every month"

export const SchedulePageNoDeps = Html.component({
	name: "SchedulePage",
	props: SchedulePageProps,
	model: SchedulePageModel,
	message: SchedulePageMessage,
	reads: { locale: localeSource },
	restore: () => ({ busy: [], refusals: {} }),
}).make({
	init: () => ({ busy: [], refusals: {} }),
	subscriptions: ($) => [PageAgent($)],
	update: {
		ToggledRoutine: ($, { routine, active }) => $.evolve({ busy: (all) => [...all, routine], refusals: (all) => ({ ...all, [routine]: "" }) })
			.run(ChangeScheduled.make({ routine, change: active ? "on" : "off" })),
		ClickedRunNow: ($, { routine }) => $.model.busy.includes(routine) ? $.model
			: $.evolve({ busy: (all) => [...all, routine], refusals: (all) => ({ ...all, [routine]: "" }) }).run(ChangeScheduled.make({ routine, change: "run" })),
		CompletedChangeRoutine: ($, { routine, reason }) => $.evolve({ busy: (all) => all.filter((r) => r !== routine), refusals: (all) => ({ ...all, [routine]: reason ?? "" }) }),
	},
	view: (h, model) => {
		const { bots, routines, now } = h.props
		const format = { timeZone, locale: localeOf(h, undefined) ?? "en-US" }
		const today = dayOf(now)
		const botOf = (id: string) => bots.find((b) => b.id === id)
		const slots: Array<Slot> = []
		for (const routine of routines) {
			const bot = botOf(routine.bot)
			if (bot === undefined) continue
			for (const run of routine.runs) if (dayOf(run.at) === today) slots.push({ key: run.id, at: run.at, routine, bot, run })
			if (!routine.active || bot.paused) continue
			for (const schedule of routine.schedules) {
				let at = nextRun(schedule, now, timeZone)
				while (at !== undefined && dayOf(at) === today) {
					slots.push({ key: `${routine.id}-${at}`, at, routine, bot, run: undefined })
					at = nextRun(schedule, at, timeZone)
				}
			}
		}
		slots.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
		const hours = [0, 3, 6, 9, 12, 15, 18, 21]
		const groups = ["Daily", "Every week", "Every month"].map((label) => ({ label, routines: routines.filter((r) => botOf(r.bot) !== undefined && cadenceOfRoutine(r) === label) }))
		const chip = (slot: Slot) => {
			const run = slot.run
			if (run === undefined) return h.span.attrs(sx(styles.chip, styles.next)).children(relativeTime(slot.at, now, format))
			if (run.status === "succeeded") return h.span.attrs(sx(styles.chip, styles.done)).children(FrameIcon(h, "check", 12), "Done")
			if (run.status === "failed") return h.span.attrs(sx(styles.chip, styles.failed)).children("Failed")
			if (run.status === "running") return h.span.attrs(sx(styles.chip, styles.running)).children("Running")
			return h.span.attrs(sx(styles.chip, styles.next)).children(run.status === "skipped" ? "Skipped" : "Stopped")
		}
		return h.section.attrs({ "aria-labelledby": "schedule-title", ...sx(styles.root) }).children(
			h.header.attrs(sx(styles.head)).children(
				SidebarButton(h, { sidebarId: h.props.sidebarId, label: "Show bots" }),
				h.h1.attrs({ id: "schedule-title", ...sx(styles.title) }).children("Routines"),
			),
			h.div.attrs(sx(styles.scroll)).children(h.div.attrs(sx(styles.page)).children(
				h.section.attrs({ "aria-labelledby": "schedule-today", ...sx(styles.section) }).children(
					h.h2.attrs({ id: "schedule-today", ...sx(styles.heading) }).children("Today", h.span.attrs(sx(styles.sub)).children(formatTime(now, format, { weekday: "long", month: "short", day: "numeric" }))),
					h.div.attrs({ "aria-hidden": "true", ...sx(styles.strip) }).children(
						hours.map((hr) => h.span.key(`h${hr}`).attrs(sx(styles.hour, styles.at(percent(hr / 24)))).children()),
						hours.map((hr) => h.span.key(`l${hr}`).attrs(sx(styles.hourLabel, styles.at(percent(hr / 24)))).children(hr === 0 ? "12a" : hr === 12 ? "12p" : hr < 12 ? `${hr}a` : `${hr - 12}p`)),
						slots.map((slot) => h.span.key(slot.key).attrs({
							title: `${slot.routine.name} · ${formatTime(slot.at, format, { hour: "numeric", minute: "2-digit" })}`,
							...sx(styles.mark, fill[slot.bot.persona.color], slot.run === undefined && styles.markUpcoming, slot.run?.status === "failed" && styles.markFailed, styles.at(percent(through(slot.at)))),
						})),
						h.span.attrs(sx(styles.now, styles.at(percent(through(now))))),
					),
					slots.length === 0
						? EmptyState(h, { title: "Nothing runs today", hint: "Routines due today show here.", density: "compact" })
						: h.ol.attrs({ "aria-label": "Today's runs", ...sx(styles.agenda) }).children(slots.map((slot) => {
							const href = slot.run?.report !== undefined ? reportHref(slot.bot.id, slot.run.report) : routineHref(slot.bot.id, slot.routine.id)
							return h.li.key(slot.key).children(h.a.attrs({ href, ...sx(styles.slot) }).children(
								h.span.attrs(sx(styles.time)).children(formatTime(slot.at, format, { hour: "numeric", minute: "2-digit" })),
								PersonaAvatar(h, { persona: slot.bot.persona, size: "sm", state: slot.run?.status === "running" ? "working" : "idle" }),
								h.span.attrs(sx(styles.slotText)).children(
									h.span.attrs(sx(styles.slotTitle)).children(slot.routine.name),
									h.span.attrs(sx(styles.slotMeta)).children(slot.run?.reason ?? (slot.run?.report !== undefined ? `${slot.bot.name} · Open the report` : slot.bot.name)),
								),
								chip(slot),
							))
						})),
				),
				h.section.attrs({ "aria-labelledby": "schedule-all", ...sx(styles.section) }).children(
					h.h2.attrs({ id: "schedule-all", ...sx(styles.heading) }).children("Every routine", h.span.attrs(sx(styles.sub)).children(`${routines.filter((r) => r.active).length} on`)),
					routines.length === 0 && EmptyState(h, { title: "No routines yet", hint: "Ask a bot to do something every morning, and it sets one up.", density: "compact" }),
					groups.filter((g) => g.routines.length > 0).map((group) => h.div.key(group.label).attrs(sx(styles.group)).children(
						h.h3.attrs(sx(styles.groupTitle)).children(group.label),
						h.ul.attrs(sx(styles.rows)).children(group.routines.map((r) => {
							const bot = botOf(r.bot)!
							const next = bot.paused ? undefined : nextRunOf(r, now)
							const busy = model.busy.includes(r.id) || r.runs[0]?.status === "running"
							const refusal = model.refusals[r.id]
							const history = [...r.runs.slice(0, 7)].reverse()
							return h.li.key(r.id).attrs(sx(styles.row)).children(
								h.a.attrs({ href: routineHref(bot.id, r.id), ...sx(styles.who) }).children(
									PersonaAvatar(h, { persona: bot.persona, size: "md", state: r.runs[0]?.status === "running" ? "working" : "idle" }),
									h.span.attrs(sx(styles.whoText)).children(
										h.span.attrs(sx(styles.slotTitle)).children(r.name),
										h.span.attrs(sx(styles.slotMeta)).children(`${bot.name} · ${bot.paused ? "Bot paused" : routineLine(r)}`),
									),
								),
								h.span.attrs({ role: "img", "aria-label": `Last ${history.length} runs: ${history.filter((x) => x.status === "succeeded").length} done`, ...sx(styles.history) }).children(
									history.map((run) => h.span.key(run.id).attrs({
										title: `${run.status === "succeeded" ? "Done" : run.status === "failed" ? "Failed" : run.status} · ${formatTime(run.at, format, { weekday: "short", hour: "numeric", minute: "2-digit" })}`,
										...sx(styles.tick, run.status === "succeeded" ? styles.tickOk : run.status === "failed" ? styles.tickBad : styles.tickSkip),
									})),
								),
								h.span.attrs(sx(styles.nextAt)).children(next === undefined ? "Off" : `Next ${relativeTime(next, now, format)}`),
								h.span.attrs(sx(styles.controls)).children(
									h.button.attrs({ type: "button", disabled: busy || bot.paused || r.instruction.trim() === "" ? "" : undefined, "aria-label": `Run ${r.name} now`, ...sx(styles.run) })
										.on("click", SchedulePageMessage.ClickedRunNow({ routine: r.id })).children(FrameIcon(h, "flow", 12), busy && r.runs[0]?.status === "running" ? "Running" : "Run now"),
									Switch(h, { key: `switch-${r.id}`, checked: r.active, size: "sm", ariaLabel: `${r.name} on`, disabled: model.busy.includes(r.id), onToggle: (active) => SchedulePageMessage.ToggledRoutine({ routine: r.id, active }) }),
								),
								refusal !== undefined && refusal !== "" && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(refusal),
							)
						})),
					)),
				),
			)),
		)
	},
})

export const SchedulePage = SchedulePageNoDeps.pipe(Component.provide(ChangeScheduled.layer.pipe(Layer.provide(BotsLive))))
