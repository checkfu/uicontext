import type { View } from "effect/ui"
import { EmptyState } from "../../../../States.ts"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { formatTime, relativeTime } from "../../../../domain/Time.ts"
import { SidebarButton } from "../../../../AppShell.ts"
import { PersonaAvatar } from "../../../../Persona.ts"
import { buttonStyle } from "../../../../Button.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, density, font, leading, motion, space, weight, typography, stroke } from "../../../../tokens.stylex.ts"
import { FrameIcon } from "../../../../AppFrame.ts"
import { type Bot, nextRunOf, type Report, type Routine, timeZone } from "../../domain/Bot.ts"
import { botHref, newHref, reportHref, routineHref } from "../../routes.ts"
import type { Waiting } from "../../services/Bots.ts"
import { pluralOf } from "../../../../domain/Format.ts"
import { localeOf } from "../../../../Locale.ts"

// `/`: what needs you today, the way a chief of staff would brief you. Needs input: cards waiting on
// your OK. Ready for review: reports you haven't opened. Up next: what runs in the next day. Each row
// is one line of state and opens where you act on it. When nothing needs you, it says so.

const fine = "@media (hover: hover) and (pointer: fine)"
const phone = "@container today (max-width: 639px)"

const styles = stylex.create({
	root: { containerName: "today", containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, height: "100%", backgroundColor: color.panel },
	// a phone's header: the sidebar's button, the page's name and New bot
	bar: { display: { default: "none", [phone]: "flex" }, alignItems: "center", gap: space.md, minHeight: density.header, paddingInlineStart: space.sm, paddingInlineEnd: space.lg, flexShrink: 0 },
	barName: { flexGrow: 1, minWidth: 0, margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	scroll: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	page: { display: "flex", flexDirection: "column", gap: space.xxl, width: "100%", maxWidth: 720, marginInline: "auto", boxSizing: "border-box",
		paddingInline: { default: space.xxl, [phone]: space.lg }, paddingBlock: { default: 40, [phone]: space.lg } },
	hello: { display: "flex", flexDirection: "column", gap: space.xs },
	title: { margin: 0, fontSize: { default: typography.pageTitleSize, [phone]: font.xxl }, fontFamily: typography.pageTitleFamily, fontWeight: typography.pageTitleWeight, letterSpacing: typography.pageTitleTracking, lineHeight: leading.title },
	date: { margin: 0, color: color.muted, fontSize: font.base },
	section: { display: "flex", flexDirection: "column", gap: space.xs },
	heading: { display: "flex", alignItems: "baseline", gap: space.sm, margin: 0, paddingInline: space.md, fontSize: font.sm, fontWeight: weight.semibold, color: color.muted },
	count: { fontVariantNumeric: "tabular-nums", color: color.faint, fontWeight: weight.medium },
	rows: { display: "flex", flexDirection: "column", gap: 1, margin: 0, padding: 0, listStyle: "none" },
	row: {
		display: "flex", alignItems: "center", gap: space.lg, minWidth: 0, padding: space.md, borderRadius: corner.card, color: color.fg, textDecoration: "none",
		backgroundColor: { default: "transparent", [fine]: { default: "transparent", ":hover": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		transitionProperty: "background-color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		transform: { default: "none", ":active": `scale(${motion.press})` },
	},
	text: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 0, flexGrow: 1 },
	rowTitle: { fontSize: font.base, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	line: { fontSize: font.sm, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	review: { color: color.success, fontWeight: weight.medium },
	input: { color: color.warning, fontWeight: weight.medium },
	live: { color: color.info, fontWeight: weight.medium },
	when: { flexShrink: 0, color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	time: { flexShrink: 0, width: 64, color: color.fg, fontSize: font.sm, fontWeight: weight.medium, fontVariantNumeric: "tabular-nums" },
	allClear: { display: "flex", alignItems: "center", gap: space.md, padding: space.lg, borderRadius: corner.card, backgroundColor: color.raised, color: color.muted, fontSize: font.sm },
	start: { color: color.fg, fontWeight: weight.medium },
})

const plural = (n: number) => pluralOf(n, "en-US")
/** "2 need your OK, 3 reports to read", or "Nothing needs you". */
const summary = (waiting: number, unread: number) => {
	const parts = [
		waiting > 0 && `${waiting} ${plural(waiting) === "one" ? "needs" : "need"} your OK`,
		unread > 0 && `${unread} ${plural(unread) === "one" ? "report" : "reports"} to read`,
	].filter((part): part is string => part !== false)
	return parts.length === 0 ? "Nothing needs you" : parts.join(", ")
}

export const TodayPage = <M>(h: Html.H<M>, options: {
	readonly bots: ReadonlyArray<Bot>
	readonly reports: ReadonlyArray<Report>
	readonly routines: ReadonlyArray<Routine>
	readonly waiting: ReadonlyArray<Waiting>
	readonly now: string
	readonly sidebarId: string
}) => {
	const { bots, now } = options
	const format = { timeZone, locale: localeOf(h, undefined) ?? "en-US" }
	const botOf = (id: string) => bots.find((b) => b.id === id)
	const unread = options.reports.filter((r) => !r.read && botOf(r.bot) !== undefined).slice(0, 8)
	const working = bots.filter((b) => !b.paused && (b.state === "working" || b.state === "thinking") && b.activity !== undefined)
	const day = Date.parse(now) + 24 * 3_600_000
	const next = options.routines
		.flatMap((r) => {
			const bot = botOf(r.bot)
			const at = bot === undefined || bot.paused ? undefined : nextRunOf(r, now)
			return at === undefined || Date.parse(at) > day || bot === undefined ? [] : [{ routine: r, bot, at }]
		})
		.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
	const section = (id: string, title: string, count: number | undefined, body: View.Input<M>) =>
		h.section.attrs({ "aria-labelledby": `today-${id}`, ...sx(styles.section) }).children(
			h.h2.attrs({ id: `today-${id}`, ...sx(styles.heading) }).children(title, count !== undefined && count > 0 && h.span.attrs(sx(styles.count)).children(String(count))),
			body,
		)

	return h.div.attrs(sx(styles.root)).children(
		h.header.attrs(sx(styles.bar)).children(
			SidebarButton(h, { sidebarId: options.sidebarId, label: "Show bots" }),
			h.p.attrs(sx(styles.barName)).children("Today"),
			h.a.attrs({ href: newHref(), ...sx(...buttonStyle({ size: "sm", tone: "primary" })) }).children(FrameIcon(h, "plus", 14), "New bot"),
		),
		h.div.attrs(sx(styles.scroll)).children(h.div.attrs(sx(styles.page)).children(
			h.header.attrs(sx(styles.hello)).children(
				h.h1.attrs(sx(styles.title)).children("Today"),
				h.p.attrs(sx(styles.date)).children(`${formatTime(now, format, { weekday: "long", month: "long", day: "numeric" })} · ${summary(options.waiting.length, unread.length)}`),
			),
			bots.length === 0 && h.p.attrs(sx(styles.allClear)).children("You have no bots yet. ", h.a.attrs({ href: newHref(), ...sx(styles.start) }).children("Make one from a sentence")),
			section("input", "Needs input", options.waiting.length, options.waiting.length === 0
				? EmptyState(h, { title: "Nothing needs your OK", hint: "Bots ask here before they act.", density: "compact" })
				: h.ul.attrs(sx(styles.rows)).children(options.waiting.map((w) => {
					const bot = botOf(w.bot)
					return bot !== undefined && h.li.key(w.entry).children(h.a.attrs({ href: botHref(bot.id), ...sx(styles.row) }).children(
						PersonaAvatar(h, { persona: bot.persona, size: "md", state: "waiting" }),
						h.span.attrs(sx(styles.text)).children(
							h.span.attrs(sx(styles.rowTitle)).children(w.title),
							h.span.attrs(sx(styles.line)).children(h.span.attrs(sx(styles.input)).children("Needs input"), ` · ${bot.name}`),
						),
						h.span.attrs(sx(styles.when)).children(relativeTime(w.at, now, format, "narrow")),
					))
				}))),
			section("review", "Ready for review", unread.length, unread.length === 0
				? EmptyState(h, { title: "Every report read", hint: "New reports show here.", density: "compact" })
				: h.ul.attrs(sx(styles.rows)).children(unread.map((r) => {
					const bot = botOf(r.bot)!
					return h.li.key(r.id).children(h.a.attrs({ href: reportHref(bot.id, r.id), ...sx(styles.row) }).children(
						PersonaAvatar(h, { persona: bot.persona, size: "md" }),
						h.span.attrs(sx(styles.text)).children(
							h.span.attrs(sx(styles.rowTitle)).children(r.title),
							h.span.attrs(sx(styles.line)).children(h.span.attrs(sx(styles.review)).children("Ready for review"), ` · ${bot.name} · ${r.summary}`),
						),
						h.span.attrs(sx(styles.when)).children(relativeTime(r.at, now, format, "narrow")),
					))
				}))),
			working.length > 0 && section("working", "Working now", undefined, h.ul.attrs(sx(styles.rows)).children(working.map((bot) =>
				h.li.key(bot.id).children(h.a.attrs({ href: botHref(bot.id), ...sx(styles.row) }).children(
					PersonaAvatar(h, { persona: bot.persona, size: "md", state: "working" }),
					h.span.attrs(sx(styles.text)).children(
						h.span.attrs(sx(styles.rowTitle)).children(bot.name),
						h.span.attrs(sx(styles.line)).children(h.span.attrs(sx(styles.live)).children(`${bot.activity}…`)),
					),
				))))),
			section("next", "Up next", next.length, next.length === 0
				? EmptyState(h, { title: "Nothing runs in the next day", hint: "Routines show here before they run.", density: "compact" })
				: h.ul.attrs(sx(styles.rows)).children(next.map(({ routine, bot, at }) =>
					h.li.key(`${routine.id}-${at}`).children(h.a.attrs({ href: routineHref(bot.id, routine.id), ...sx(styles.row) }).children(
						h.span.attrs(sx(styles.time)).children(formatTime(at, format, { hour: "numeric", minute: "2-digit" })),
						PersonaAvatar(h, { persona: bot.persona, size: "sm" }),
						h.span.attrs(sx(styles.text)).children(
							h.span.attrs(sx(styles.rowTitle)).children(routine.name),
							h.span.attrs(sx(styles.line)).children(`${bot.name} · ${relativeTime(at, now, format)}`),
						),
					))))),
		)),
	)
}
