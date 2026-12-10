import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { relativeTime } from "../../../../domain/Time.ts"
import { SidebarButton } from "../../../../AppShell.ts"
import { PersonaAvatar } from "../../../../Persona.ts"
import { buttonStyle } from "../../../../Button.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, density, elevation, font, leading, motion, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { FrameIcon } from "../../../../AppFrame.ts"
import { type Bot, nextRunOf, type Report, type Routine, timeZone } from "../../domain/Bot.ts"
import { botHref, newGroupHref, newHref } from "../../routes.ts"
import { tint } from "../../components/tint.ts"
import { TeamShelf } from "../../components/TeamShelf.ts"
import { localeOf } from "../../../../Locale.ts"

// `/bots`: every bot as a card, like a team page. Its face, name and role; what it's doing or
// waiting on; its latest report; and when it works next. The primary bot comes first. A card for a
// new bot, and one for a new group, close the grid. Below, the bots coworkers shared, to add.

const fine = "@media (hover: hover) and (pointer: fine)"
const phone = "@container directory (max-width: 639px)"

const styles = stylex.create({
	root: { containerName: "directory", containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, height: "100%", backgroundColor: color.panel },
	head: { display: "flex", alignItems: "center", gap: space.sm, flexShrink: 0, minHeight: density.header, paddingInlineStart: { default: space.xxl, [phone]: space.sm }, paddingInlineEnd: { default: space.xxl, [phone]: space.lg },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	title: { margin: 0, flexGrow: 1, fontSize: font.sm, fontWeight: weight.medium },
	scroll: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	grid: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: space.lg, margin: 0, padding: { default: space.xxl, [phone]: space.lg }, listStyle: "none" },
	card: {
		position: "relative", display: "flex", flexDirection: "column", gap: space.md, height: "100%", boxSizing: "border-box", padding: space.xl, borderRadius: corner.card,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel, color: color.fg, textDecoration: "none",
		boxShadow: { default: "none", [fine]: { default: "none", ":hover": elevation.raised } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
		transitionProperty: "box-shadow, transform", transitionDuration: motion.base, transitionTimingFunction: motion.easeOut,
		transform: { default: "none", ":active": `scale(${motion.press})` },
	},
	pausedCard: { opacity: 0.7 },
	top: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0 },
	names: { display: "flex", flexDirection: "column", minWidth: 0, flexGrow: 1 },
	name: { margin: 0, display: "flex", alignItems: "center", gap: space.xs, fontSize: font.lg, fontWeight: weight.semibold, minWidth: 0 },
	// the ellipsis needs a box of its own: a flex row's bare text is cut without one
	nameText: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	role: { color: color.muted, fontSize: font.sm, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	star: { display: "inline-flex", flexShrink: 0, color: color.warning },
	state: { alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: space.xs, minHeight: 22, paddingInline: space.md, borderRadius: corner.pill, fontSize: font.xs, fontWeight: weight.medium },
	stateDot: { width: 6, height: 6, borderRadius: corner.pill, backgroundColor: "currentColor", flexShrink: 0 },
	working: { color: color.info },
	waiting: { color: color.warning },
	paused: { color: color.muted, backgroundColor: color.selected },
	idle: { color: color.success },
	status: { margin: 0, fontSize: font.sm, lineHeight: leading.body, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", overflowWrap: "anywhere" },
	foot: { display: "flex", flexDirection: "column", gap: space.xxs, marginTop: "auto", paddingTop: space.md, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line, color: color.faint, fontSize: font.xs },
	footLine: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	unread: { position: "absolute", top: space.lg, insetInlineEnd: space.lg, width: 8, height: 8, borderRadius: corner.pill, backgroundColor: color.info },
	add: { alignItems: "center", justifyContent: "center", textAlign: "center", borderStyle: "dashed", color: color.muted, minHeight: 180 },
	addIcon: { display: "grid", placeItems: "center", width: `calc(${density.control} + 8px)`, height: `calc(${density.control} + 8px)`, borderRadius: corner.pill, backgroundColor: color.selected, color: color.fg },
	addTitle: { color: color.fg, fontWeight: weight.semibold, fontSize: font.base },
	addHint: { fontSize: font.sm, lineHeight: leading.body, maxWidth: "26ch" },
})

const stateOf = (bot: Bot) =>
	bot.paused ? { label: "Paused", style: styles.paused }
		: bot.state === "working" || bot.state === "thinking" ? { label: bot.activity ?? "Working", style: styles.working }
		: bot.state === "waiting" ? { label: "Needs you", style: styles.waiting }
		: { label: "Active", style: styles.idle }

export const DirectoryPage = <M>(h: Html.H<M>, options: {
	readonly bots: ReadonlyArray<Bot>
	readonly routines: ReadonlyArray<Routine>
	readonly reports: ReadonlyArray<Report>
	readonly now: string
	readonly sidebarId: string
}) => {
	const { now } = options
	const format = { timeZone, locale: localeOf(h, undefined) ?? "en-US" }
	const bots = [...options.bots].sort((a, b) => Number(b.primary) - Number(a.primary) || Number(a.paused) - Number(b.paused) || a.name.localeCompare(b.name))
	return h.section.attrs({ "aria-labelledby": "directory-title", ...sx(styles.root) }).children(
		h.header.attrs(sx(styles.head)).children(
			SidebarButton(h, { sidebarId: options.sidebarId, label: "Show bots" }),
			h.h1.attrs({ id: "directory-title", ...sx(styles.title) }).children("All bots"),
			h.a.attrs({ href: newHref(), ...sx(...buttonStyle({ size: "sm", tone: "primary" })) }).children(FrameIcon(h, "plus", 14), "New bot"),
		),
		h.div.attrs(sx(styles.scroll)).children(h.ul.attrs({ "aria-label": "Bots", ...sx(styles.grid) }).children(
			bots.map((bot) => {
				const state = stateOf(bot)
				const latest = options.reports.find((r) => r.bot === bot.id)
				const next = bot.paused ? undefined : options.routines.filter((r) => r.bot === bot.id).map((r) => nextRunOf(r, now)).filter((at): at is string => at !== undefined).sort()[0]
				return h.li.key(bot.id).children(h.a.attrs({
					href: botHref(bot.id), "aria-label": `${bot.name}, ${bot.role}, ${state.label}${bot.unread ? ", unread" : ""}`,
					...sx(styles.card, bot.paused && styles.pausedCard),
				}).children(
					bot.unread && h.span.attrs({ "aria-hidden": "true", ...sx(styles.unread) }),
					h.div.attrs(sx(styles.top)).children(
						PersonaAvatar(h, { persona: bot.persona, size: "lg", state: bot.paused ? "idle" : bot.state }),
						h.div.attrs(sx(styles.names)).children(
							h.h2.attrs({ title: bot.name, ...sx(styles.name) }).children(h.span.attrs(sx(styles.nameText)).children(bot.name), bot.primary && h.span.attrs({ title: "Primary bot", ...sx(styles.star) }).children(FrameIcon(h, "star", 14))),
							h.span.attrs(sx(styles.role)).children(bot.primary ? `${bot.role} · Primary` : bot.role),
						),
					),
					h.span.attrs(sx(styles.state, state.style, !bot.paused && tint[bot.persona.color])).children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.stateDot) }), state.label),
					h.p.attrs(sx(styles.status)).children(bot.status),
					h.div.attrs(sx(styles.foot)).children(
						h.span.attrs(sx(styles.footLine)).children(latest === undefined ? "No reports yet" : `Last report: ${latest.title} · ${relativeTime(latest.at, now, format)}`),
						h.span.attrs(sx(styles.footLine)).children(bot.paused ? "Routines paused" : next === undefined ? "Works when you message it" : `Next run ${relativeTime(next, now, format)}`),
					),
				))
			}),
			h.li.key("new").children(h.a.attrs({ href: newHref(), ...sx(styles.card, styles.add) }).children(
				h.span.attrs(sx(styles.addIcon)).children(FrameIcon(h, "plus", 18)),
				h.span.attrs(sx(styles.addTitle)).children("New bot"),
				h.span.attrs(sx(styles.addHint)).children("Describe it in a sentence: what it does, when, and where."),
			)),
			h.li.key("group").children(h.a.attrs({ href: newGroupHref(), ...sx(styles.card, styles.add) }).children(
				h.span.attrs(sx(styles.addIcon)).children(FrameIcon(h, "people", 18)),
				h.span.attrs(sx(styles.addTitle)).children("New group"),
				h.span.attrs(sx(styles.addHint)).children("Talk to several bots at once. Mention one to bring it in."),
			)),
		), TeamShelf(h, { key: "shelf", props: {} })),
	)
}
