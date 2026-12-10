import type { View } from "effect/ui"
import { EmptyState } from "../../../States.ts"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { formatStamp, relativeTime } from "../../../domain/Time.ts"
import { type Outcome, pendingOf, refusalOf } from "../../../domain/Outcome.ts"
import { ComputerPreview } from "../../../Computer.ts"
import { PersonaAvatar } from "../../../Persona.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke, tracking, weight, state } from "../../../tokens.stylex.ts"
import { FrameIcon } from "../../../AppFrame.ts"
import { InlineNotice } from "../../../InlineNotice.ts"
import { BotSettings } from "./BotSettings.ts"
import { type Bot, connections, nextRunOf, possessive, type Report, type Routine, routineLine, type Screen, timeZone, tools } from "../domain/Bot.ts"
import { screenImage } from "../domain/screen.ts"
import { memoryHref, reportHref, routineHref, skillsHref, secretsHref, teamHref, channelsHref } from "../routes.ts"
import { localeOf } from "../../../Locale.ts"

// A bot's profile, in the panel beside its conversation: its face, role and state with Pause and Run
// now; what it does in its own words; its routines with when each runs next; the tools it may use
// (those that act outside ask first), its connections and where it works; memory and skills; its
// computer; what it did lately; and Delete, which asks once more.

const fine = "@media (hover: hover) and (pointer: fine)"
const coarse = "@media (pointer: coarse)"

const styles = stylex.create({
	top: { display: "flex", flexDirection: "column", alignItems: "center", gap: space.sm, textAlign: "center", paddingTop: space.md },
	name: { margin: 0, fontSize: font.xl, fontWeight: `calc(${weight.semibold} + 50)`, letterSpacing: tracking.title, overflowWrap: "anywhere" },
	role: { margin: 0, maxWidth: "100%", color: color.muted, fontSize: font.sm, overflowWrap: "anywhere" },
	badges: { display: "flex", flexWrap: "wrap", justifyContent: "center", gap: space.xs },
	badge: { display: "inline-flex", alignItems: "center", gap: space.xs, paddingInline: space.md, minHeight: 22, borderRadius: corner.pill, backgroundColor: color.selected, color: color.muted, fontSize: font.xs, fontWeight: weight.medium },
	active: { color: color.success },
	paused: { color: color.warning },
	dot: { width: 6, height: 6, borderRadius: corner.pill, backgroundColor: "currentColor" },
	actions: { display: "flex", justifyContent: "center", flexWrap: "wrap", gap: space.sm, paddingTop: space.xs },
	button: {
		display: "inline-flex", alignItems: "center", justifyContent: "center", gap: space.xs, minHeight: density.control, paddingInline: space.lg,
		borderRadius: corner.pill, borderWidth: stroke.control, borderStyle: "solid", borderColor: color.line, backgroundColor: { default: color.panel, [fine]: { default: color.panel, ":hover": color.hover } },
		color: color.fg, fontFamily: "inherit", fontSize: font.sm, fontWeight: weight.medium, cursor: "pointer", textDecoration: "none",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
		transitionProperty: "background-color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		transform: { default: "none", ":active": `scale(${motion.press})` },
		opacity: { default: 1, ":disabled": state.disabled },
	},
	primary: { borderColor: color.fg, backgroundColor: { default: color.fg, [fine]: { default: color.fg, ":hover": color.fg } }, color: color.panel },
	danger: { color: color.danger },
	dangerSolid: { borderColor: color.danger, backgroundColor: { default: color.danger, [fine]: { default: color.danger, ":hover": color.danger } }, color: color.accentFg },
	section: { display: "flex", flexDirection: "column", gap: space.sm },
	sectionHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.sm, minHeight: 28 },
	sectionTitle: { margin: 0, color: color.muted, fontSize: font.sm, fontWeight: weight.medium },
	text: { margin: 0, fontSize: font.sm, lineHeight: leading.body, overflowWrap: "anywhere" },
	rows: { display: "flex", flexDirection: "column", gap: 1, margin: 0, padding: 0, listStyle: "none" },
	row: { display: "flex", alignItems: "flex-start", gap: space.md, paddingBlock: space.sm, paddingInline: space.sm, borderRadius: corner.control,
		color: color.fg, textDecoration: "none", backgroundColor: { default: "transparent", [fine]: { default: "transparent", ":hover": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})` },
	rowIcon: { display: "grid", placeItems: "center", flexShrink: 0, width: 18, height: 20, color: color.success },
	rowIconOff: { color: color.faint },
	rowText: { display: "flex", flexDirection: "column", gap: 1, minWidth: 0, flexGrow: 1 },
	rowName: { fontSize: font.sm, fontWeight: weight.medium, overflowWrap: "anywhere" },
	rowMeta: { color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	chips: { display: "flex", flexWrap: "wrap", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	chip: { display: "inline-flex", alignItems: "center", gap: space.xs, minHeight: `calc(${density.control} - 6px)`, paddingInline: space.md, borderRadius: corner.control, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, fontSize: font.xs, color: color.fg },
	asks: { color: color.warning, fontWeight: weight.medium },
	iconButton: { display: "grid", placeItems: "center", flexShrink: 0, width: { default: `calc(${density.control} - 4px)`, [coarse]: density.control }, height: { default: `calc(${density.control} - 4px)`, [coarse]: density.control }, padding: 0, borderWidth: 0, borderRadius: corner.control,
		backgroundColor: { default: "transparent", [fine]: { default: "transparent", ":hover": color.hover } }, color: color.muted, cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` } },
	status: { width: 8, height: 8, marginBlockStart: space.sm, flexShrink: 0, borderRadius: corner.pill },
	succeeded: { backgroundColor: color.success },
	failed: { backgroundColor: color.danger },
	running: { backgroundColor: color.info },
	other: { backgroundColor: color.faint },
	confirm: { display: "flex", flexDirection: "column", gap: space.md, padding: space.lg, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.danger },
	/** leaving loses only your conversation: a quieter frame than deleting */
	confirmQuiet: { borderColor: color.line },
	confirmText: { margin: 0, fontSize: font.sm, lineHeight: leading.body },
	confirmActions: { display: "flex", gap: space.sm, flexWrap: "wrap" },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
})

export interface ProfileOptions<M> {
	/** names this copy: the panel's or the sheet's */
	readonly where: string
	readonly bot: Bot
	readonly routines: ReadonlyArray<Routine>
	readonly reports: ReadonlyArray<Report>
	readonly now: string
	readonly screen: Screen | undefined
	readonly running: boolean
	readonly confirmingDelete: boolean
	readonly change: Outcome | null
	readonly routineOutcome: Outcome | null
	readonly control: Outcome | null
	readonly on: {
		readonly pause: M
		readonly resume: M
		readonly delete: M
		readonly cancelDelete: M
		readonly confirmDelete: M
		readonly newRoutine: M
		readonly runRoutine: (routine: string) => M
		readonly openScreen: M
		readonly takeOver: M
		readonly handBack: M
	}
}

const runWords = { succeeded: "Done", failed: "Failed", running: "Running", queued: "Queued", waiting: "Waiting", stopped: "Stopped", skipped: "Skipped", refused: "Refused" } as const

export const ProfilePanel = <M>(h: Html.H<M>, options: ProfileOptions<M>) => {
	const { bot, routines, now, where, on } = options
	const format = { timeZone, locale: localeOf(h, undefined) ?? "en-US" }
	const busy = pendingOf(options.change) !== null
	const first = routines.find((r) => r.active) ?? routines[0]
	const activity = routines
		.flatMap((r) => r.runs.map((run) => ({ run, routine: r })))
		.sort((a, b) => Date.parse(b.run.at) - Date.parse(a.run.at))
		.slice(0, 6)
	const section = (id: string, title: string, body: View.Input<M>) =>
		h.section.key(`${id}-${where}`).attrs({ "aria-labelledby": `${id}-${where}`, ...sx(styles.section) }).children(
			h.h3.attrs({ id: `${id}-${where}`, ...sx(styles.sectionTitle) }).children(title),
			body,
		)
	const toolNames = tools.filter((t) => bot.tools.includes(t.id))
	const apps = connections.filter((c) => bot.connections.includes(c.id))
	const refusal = refusalOf(options.change) ?? refusalOf(options.routineOutcome)
	return [
		h.div.key(`top-${where}`).attrs(sx(styles.top)).children(
			PersonaAvatar(h, { persona: bot.persona, size: "xl", state: bot.paused ? "idle" : options.running ? "working" : bot.state }),
			h.h2.attrs(sx(styles.name)).children(bot.name),
			h.p.attrs(sx(styles.role)).children(bot.owner === undefined ? bot.role : `${bot.role} · shared by ${bot.owner}`),
			h.div.attrs(sx(styles.badges)).children(
				bot.primary && h.span.attrs(sx(styles.badge)).children(FrameIcon(h, "star", 12), "Primary bot"),
				h.span.attrs(sx(styles.badge, bot.paused ? styles.paused : styles.active)).children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot) }), bot.paused ? "Paused" : options.running ? "Working" : "Active"),
			),
			h.div.attrs(sx(styles.actions)).children(
				first !== undefined && h.button.attrs({ type: "button", disabled: bot.paused || options.running || pendingOf(options.routineOutcome) !== null ? "" : undefined, ...sx(styles.button, styles.primary) })
					.on("click", on.runRoutine(first.id)).children(FrameIcon(h, "flow", 14), "Run now"),
				bot.locked === undefined && (bot.paused
					? h.button.attrs({ type: "button", disabled: busy ? "" : undefined, ...sx(styles.button) }).on("click", on.resume).children("Resume")
					: h.button.attrs({ type: "button", disabled: busy ? "" : undefined, ...sx(styles.button) }).on("click", on.pause).children(FrameIcon(h, "pause", 14), "Pause")),
			),
			bot.locked !== undefined && InlineNotice(h, { tone: "info", text: bot.locked }),
			refusal !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(refusal),
		),
		section("does", "What it does", h.p.attrs(sx(styles.text)).children(bot.instructions)),
		h.section.key(`routines-${where}`).attrs({ "aria-labelledby": `routines-${where}`, ...sx(styles.section) }).children(
			h.div.attrs(sx(styles.sectionHead)).children(
				h.h3.attrs({ id: `routines-${where}`, ...sx(styles.sectionTitle) }).children("Schedule"),
				bot.locked === undefined && h.button.attrs({ type: "button", "aria-label": "New routine", title: "New routine", ...sx(styles.iconButton) }).on("click", on.newRoutine).children(FrameIcon(h, "plus", 16)),
			),
			routines.length === 0
				? EmptyState(h, { title: "No routines yet", ...(bot.locked !== undefined ? {} : { hint: `Ask ${bot.name} to do something every morning, and it sets one up.` }), density: "compact" })
				: h.ul.attrs(sx(styles.rows)).children(routines.map((r) => {
					const next = nextRunOf(r, now)
					return h.li.key(r.id).children(h.a.attrs({ href: routineHref(bot.id, r.id), ...sx(styles.row) }).children(
						h.span.attrs(sx(styles.rowIcon, (!r.active || bot.paused) && styles.rowIconOff)).children(FrameIcon(h, r.active && !bot.paused ? "clock" : "pause", 15)),
						h.span.attrs(sx(styles.rowText)).children(
							h.span.attrs(sx(styles.rowName)).children(r.name),
							h.span.attrs(sx(styles.rowMeta)).children(routineLine(r)),
							next !== undefined && !bot.paused && h.span.attrs(sx(styles.rowMeta)).children(`Next ${relativeTime(next, now, format)}`),
						),
					))
				})),
		),
		section("tools", "Tools", h.ul.attrs(sx(styles.chips)).children(toolNames.map((t) =>
			h.li.key(t.id).attrs({ title: t.description, ...sx(styles.chip) }).children(t.name, t.asks && h.span.attrs(sx(styles.asks)).children("· asks first"))))),
		apps.length > 0 && section("connections", "Connections", h.ul.attrs(sx(styles.chips)).children(apps.map((c) => h.li.key(c.id).attrs({ title: c.account, ...sx(styles.chip) }).children(c.name)))),
		section("where", "Works in", h.ul.attrs(sx(styles.chips)).children(bot.where.map((w) => h.li.key(w).attrs(sx(styles.chip)).children(w)))),
		h.section.key(`knows-${where}`).attrs({ "aria-label": "What it knows", ...sx(styles.section) }).children(
			h.ul.attrs(sx(styles.rows)).children(
				h.li.key("memory").children(h.a.attrs({ href: memoryHref(bot.id), ...sx(styles.row) }).children(
					h.span.attrs(sx(styles.rowIcon, styles.rowIconOff)).children(FrameIcon(h, "brain", 15)),
					h.span.attrs(sx(styles.rowText)).children(h.span.attrs(sx(styles.rowName)).children("Memory"), h.span.attrs(sx(styles.rowMeta)).children("What it remembers and why")),
				)),
				h.li.key("skills").children(h.a.attrs({ href: skillsHref(bot.id), ...sx(styles.row) }).children(
					h.span.attrs(sx(styles.rowIcon, styles.rowIconOff)).children(FrameIcon(h, "spark", 15)),
					h.span.attrs(sx(styles.rowText)).children(h.span.attrs(sx(styles.rowName)).children("Skills"), h.span.attrs(sx(styles.rowMeta)).children("What it knows how to do")),
				)),
				h.li.key("team").children(h.a.attrs({ href: teamHref(bot.id), ...sx(styles.row) }).children(
					h.span.attrs(sx(styles.rowIcon, styles.rowIconOff)).children(FrameIcon(h, "people", 15)),
					h.span.attrs(sx(styles.rowText)).children(h.span.attrs(sx(styles.rowName)).children("Team"), h.span.attrs(sx(styles.rowMeta)).children("Who has a seat, and what waits for a manager")),
				)),
				h.li.key("channels").children(h.a.attrs({ href: channelsHref(bot.id), ...sx(styles.row) }).children(
					h.span.attrs(sx(styles.rowIcon, styles.rowIconOff)).children(FrameIcon(h, "chat", 15)),
					h.span.attrs(sx(styles.rowText)).children(h.span.attrs(sx(styles.rowName)).children("Channels"), h.span.attrs(sx(styles.rowMeta)).children("Where it works in team chat")),
				)),
				h.li.key("secrets").children(h.a.attrs({ href: secretsHref(bot.id), ...sx(styles.row) }).children(
					h.span.attrs(sx(styles.rowIcon, styles.rowIconOff)).children(FrameIcon(h, "key", 15)),
					h.span.attrs(sx(styles.rowText)).children(h.span.attrs(sx(styles.rowName)).children("Secrets"), h.span.attrs(sx(styles.rowMeta)).children("Keys and logins it uses without seeing")),
				)),
			),
		),
		options.screen !== undefined && h.div.key(`screen-${where}`).children(ComputerPreview(h, {
			src: screenImage(options.screen), label: `${possessive(bot.name)} computer`, live: options.running || options.screen.state === "live", control: options.screen.control,
			...(options.screen.note === undefined ? {} : { note: options.screen.note }),
			onOpen: on.openScreen, onTakeOver: on.takeOver, onHandBack: on.handBack, busy: pendingOf(options.control) !== null,
		})),
		section("activity", "Recent runs", activity.length === 0
			? EmptyState(h, { title: "No runs yet", hint: "Each run shows here with what it did.", density: "compact" })
			: h.ul.attrs(sx(styles.rows)).children(activity.map(({ run, routine }) => {
				const body = [
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.status, run.status === "succeeded" ? styles.succeeded : run.status === "failed" ? styles.failed : run.status === "running" ? styles.running : styles.other) }),
					h.span.attrs(sx(styles.rowText)).children(
						h.span.attrs(sx(styles.rowName)).children(routine.name),
						h.span.attrs(sx(styles.rowMeta)).children(`${runWords[run.status]} · ${formatStamp(run.at, now, format)}`),
						run.reason !== undefined && h.span.attrs(sx(styles.rowMeta)).children(run.reason),
					),
				]
				return h.li.key(run.id).children(run.report === undefined
					? h.div.attrs(sx(styles.row)).children(...body)
					: h.a.attrs({ href: reportHref(bot.id, run.report), ...sx(styles.row) }).children(...body))
			}))),
		BotSettings(h, { key: `settings-${where}-${bot.id}`, props: { bot, where } }),
		// a coworker's bot isn't yours to delete: you leave it, and it goes back on the shelf
		bot.owner !== undefined
			? h.div.key(`leave-${where}`).children(options.confirmingDelete
				? h.div.attrs({ role: "alertdialog", "aria-label": `Leave ${bot.name}`, ...sx(styles.confirm, styles.confirmQuiet) }).children(
					h.p.attrs(sx(styles.confirmText)).children(`Leave ${bot.name}? Your conversation with it goes. You can add it again from Shared by your team.`),
					h.div.attrs(sx(styles.confirmActions)).children(
						h.button.attrs({ type: "button", disabled: busy ? "" : undefined, ...sx(styles.button, styles.primary) }).on("click", on.confirmDelete).children(`Leave ${bot.name}`),
						h.button.attrs({ type: "button", ...sx(styles.button) }).on("click", on.cancelDelete).children("Stay"),
					),
				)
				: h.button.attrs({ type: "button", ...sx(styles.button) }).on("click", on.delete).children(`Leave ${bot.name}`))
			: bot.locked === undefined && h.div.key(`delete-${where}`).children(options.confirmingDelete
				? h.div.attrs({ role: "alertdialog", "aria-label": `Delete ${bot.name}`, ...sx(styles.confirm) }).children(
					h.p.attrs(sx(styles.confirmText)).children(`Delete ${bot.name}? Its routines stop, and its conversation and reports go with it. This can't be undone.`),
					h.div.attrs(sx(styles.confirmActions)).children(
						h.button.attrs({ type: "button", disabled: busy ? "" : undefined, ...sx(styles.button, styles.dangerSolid) }).on("click", on.confirmDelete).children(`Delete ${bot.name}`),
						h.button.attrs({ type: "button", ...sx(styles.button) }).on("click", on.cancelDelete).children("Keep"),
					),
				)
				: h.button.attrs({ type: "button", ...sx(styles.button, styles.danger) }).on("click", on.delete).children(FrameIcon(h, "trash", 14), `Delete ${bot.name}`)),
	]
}
