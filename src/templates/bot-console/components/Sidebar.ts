import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Avatar } from "../../../Avatar.ts"
import { field } from "../../../FormControls.ts"
import { formatStamp } from "../../../domain/Time.ts"
import { AgentGroup, AgentList, AgentRow } from "../../../AgentList.ts"
import { PersonaAvatar } from "../../../Persona.ts"
import { Spoken } from "../../../Spoken.ts"
import { sx, liveRegion } from "../../../Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke, weight } from "../../../tokens.stylex.ts"
import { type FrameCreate, FrameIcon, SidebarCreate } from "../../../AppFrame.ts"
import { type Bot, type Group, me, type Routine, sectionOf, sections, timeZone } from "../domain/Bot.ts"
import { botHref, connectionsHref, directoryHref, groupHref, newGroupHref, pagesHref, scheduleHref, searchHref, todayHref, usageHref, membersHref, activityHref, reviewHref, policyHref } from "../routes.ts"
import { localeOf } from "../../../Locale.ts"

// The sidebar: Today, All bots and Routines at the top, then your bots grouped by how often they work
// on their own (Daily, Every week, On request), with pinned ones first and paused ones last, then
// group conversations.
// Each bot shows its face, role, latest line and a dot for news. Connections and you at the bottom.

const fine = "@media (hover: hover) and (pointer: fine)"
const coarse = "@media (pointer: coarse)"

const styles = stylex.create({
	body: { display: "flex", flexDirection: "column", gap: space.md, flexGrow: 1, minHeight: 0, paddingBlock: space.md },
	create: { display: "flex", flexDirection: "column", paddingInline: space.sm },
	nav: { display: "flex", flexDirection: "column", gap: 1, paddingInline: space.md },
	link: {
		display: "flex", alignItems: "center", gap: space.md, minWidth: 0, minHeight: density.navRow, paddingInline: space.md, borderRadius: corner.control,
		color: { default: color.muted, [fine]: { default: color.muted, ":hover": color.fg } },
		// a row is held with a fill, not a squeeze; its highlight arrives at once and lingers as it leaves
		backgroundColor: { default: "transparent", ":active": color.pressed, [fine]: { default: "transparent", ":hover": color.hover, ":active": color.pressed } },
		fontSize: font.sm, fontWeight: weight.medium, textDecoration: "none",
		transitionProperty: "background-color, color", transitionDuration: { default: motion.hover, [fine]: { default: motion.hover, ":hover": "0s" } }, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	current: { color: color.fg, backgroundColor: { default: color.selected, [fine]: { default: color.selected, ":hover": color.selected } } },
	label: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	count: { flexShrink: 0, color: color.faint, fontSize: font.meta, fontWeight: weight.regular, textAlign: "end", fontVariantNumeric: "tabular-nums", boxSizing: "border-box" },
	search: { position: "relative", display: "flex", alignItems: "center", marginInline: space.md, color: color.faint },
	searchIcon: { position: "absolute", insetInlineStart: 10, display: "flex", pointerEvents: "none" },
	input: { width: "100%", minWidth: 0, paddingInlineStart: 32, borderColor: { default: "transparent", ":focus-visible": color.fg },
		backgroundColor: { default: color.selected, ":focus-visible": color.panel } },
	scroll: { display: "flex", flexDirection: "column", gap: space.md, flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", paddingInline: space.sm },
	empty: { margin: 0, paddingBlock: space.xl, paddingInline: space.lg, color: color.muted, fontSize: font.sm, textAlign: "center", lineHeight: leading.body, overflowWrap: "anywhere" },
	heading: { display: "flex", alignItems: "center", justifyContent: "space-between", margin: 0, paddingInline: space.md, paddingBlock: space.xs, color: color.faint, fontSize: font.meta, fontWeight: weight.medium },
	groups: { display: "flex", flexDirection: "column", gap: 1, margin: 0, padding: 0, listStyle: "none" },
	group: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0, paddingBlock: space.sm, paddingInline: space.md, borderRadius: corner.control, color: color.fg, textDecoration: "none",
		backgroundColor: { default: "transparent", [fine]: { default: "transparent", ":hover": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})` },
	faces: { display: "flex", flexShrink: 0, width: 40 },
	face: { marginInlineStart: -10, ":first-child": { marginInlineStart: 0 } },
	groupText: { display: "flex", flexDirection: "column", minWidth: 0, flexGrow: 1 },
	groupName: { fontSize: font.sm, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	groupPreview: { color: color.muted, fontSize: font.xs, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	dot: { flexShrink: 0, width: 8, height: 8, borderRadius: corner.pill, backgroundColor: color.info },
	plus: { display: "grid", placeItems: "center", width: { default: density.chip, [coarse]: density.control }, height: { default: density.chip, [coarse]: density.control }, borderRadius: corner.control, color: color.muted, textDecoration: "none",
		backgroundColor: { default: "transparent", [fine]: { default: "transparent", ":hover": color.hover } }, outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` } },
	foot: { display: "flex", flexDirection: "column", gap: 1, paddingInline: space.md, paddingTop: space.sm, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
})


export type SidebarPage = "today" | "directory" | "schedule" | "pages" | "search" | "new" | "connections" | "usage" | "members" | "activity" | "review" | "policy" | "other"

export const Sidebar = <M>(h: Html.H<M>, options: {
	readonly bots: ReadonlyArray<Bot>
	readonly groups: ReadonlyArray<Group>
	readonly routines: ReadonlyArray<Routine>
	readonly loading: boolean
	readonly page: SidebarPage
	readonly bot: string | undefined
	readonly group: string | undefined
	readonly now: string
	readonly query: string
	/** what's waiting on you, for Today's badge */
	readonly waiting: number
	readonly onQuery: (query: string) => M
	/** the one create action, above the places */
	readonly create: FrameCreate<M>
}) => {
	const query = options.query.trim().toLowerCase()
	const shown = query === ""
		? options.bots
		: options.bots.filter((b) => [b.name, b.role, b.status].some((t) => t.toLowerCase().includes(query)))
	const nav = (href: string, page: SidebarPage, icon: Parameters<typeof FrameIcon>[1], label: string, count?: number) =>
		h.a.attrs({ href, "aria-current": options.page === page ? "page" : undefined, ...sx(styles.link, options.page === page && styles.current) }).children(
			FrameIcon(h, icon, 16),
			h.span.attrs(sx(styles.label)).children(label),
			count !== undefined && count > 0 && h.span.attrs({ "aria-label": `${count} waiting on you`, ...sx(styles.count) }).children(String(count)),
		)
	const stamp = (iso: string) => formatStamp(iso, options.now, { timeZone, locale: localeOf(h, undefined) ?? "en-US" })
	const groups = options.groups.filter((g) => query === "" || g.name.toLowerCase().includes(query))
	return h.div.attrs(sx(styles.body)).children(
		h.div.attrs(sx(styles.create)).children(SidebarCreate(h, options.create)),
		h.nav.attrs({ "aria-label": "Bots", ...sx(styles.nav) }).children(
			nav(todayHref(), "today", "sun", "Today", options.waiting),
			nav(directoryHref(), "directory", "bot", "All bots"),
			nav(scheduleHref(), "schedule", "clock", "Routines"),
			nav(pagesHref(), "pages", "doc", "Pages"),
			nav(searchHref(), "search", "search", "Search past work"),
		),
		h.label.attrs(sx(styles.search)).children(
			h.span.attrs(sx(styles.searchIcon)).children(FrameIcon(h, "search", 15)),
			h.input.attrs({ type: "search", placeholder: "Search", "aria-label": "Search bots and groups", autocomplete: "off", ...sx(field.input, styles.input) })
				.value(options.query)
				.on("input", ({ value }) => options.onQuery(value)),
		),
		h.div.attrs(sx(styles.scroll)).children(
			// the box finds bots by name; what they said is one step away
			query !== "" && h.a.attrs({ href: searchHref(options.query.trim()), ...sx(styles.link) }).children(
				FrameIcon(h, "search", 16),
				h.span.attrs(sx(styles.label)).children(`Search past work for “${options.query.trim()}”`),
			),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.empty) }).children((!options.loading && shown.length === 0 && groups.length === 0) ? query === "" ? "No bots yet. Make one from a sentence." : `Nothing matches “${options.query.trim()}”.` : null),
			!(!options.loading && shown.length === 0 && groups.length === 0) && AgentList(h, {
					label: "Your bots",
					children: sections.map((cadence) => {
						const members = shown.filter((b) => sectionOf(b, options.routines) === cadence)
						return members.length > 0 && AgentGroup(h, {
							key: cadence, label: cadence,
							children: members.map((b) => AgentRow(h, {
								// no role chip: in a sidebar row it only fits cut off; the bot's page shows it under the name
								key: b.id, href: botHref(b.id), name: b.name, persona: b.persona,
								state: b.paused ? "idle" : b.state, ...(b.activity === undefined ? {} : { activity: b.activity }),
								stamp: stamp(b.at), preview: b.status, lines: 1, unread: b.unread, current: b.id === options.bot, starred: b.primary,
							})),
						})
					}),
				}),
			groups.length > 0 && h.section.attrs({ "aria-labelledby": "bots-groups" }).children(
				h.h2.attrs({ id: "bots-groups", ...sx(styles.heading) }).children(
					"Groups",
					h.a.attrs({ href: newGroupHref(), "aria-label": "New group", title: "New group", ...sx(styles.plus) }).children(FrameIcon(h, "plus", 14)),
				),
				h.ul.attrs(sx(styles.groups)).children(groups.map((g) => {
					const faces = options.bots.filter((b) => g.members.includes(b.id)).slice(0, 3)
					const on = g.id === options.group
					return h.li.key(g.id).children(h.a.attrs({
						href: groupHref(g.id), "aria-current": on ? "page" : undefined,
						...sx(styles.group, on && styles.current),
					}).children(...Spoken(h, `${g.name}${g.unread ? ", unread" : ""}`,
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.faces) }).children(faces.map((b) => h.span.key(b.id).attrs(sx(styles.face)).children(PersonaAvatar(h, { persona: b.persona, size: "sm" })))),
						h.span.attrs(sx(styles.groupText)).children(
							h.span.attrs(sx(styles.groupName)).children(g.name),
							h.span.attrs(sx(styles.groupPreview)).children(g.status),
						),
						g.unread && h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot) }),
					)))
				})),
			),
		),
		h.nav.attrs({ "aria-label": "Account", ...sx(styles.foot) }).children(
			nav(connectionsHref(), "connections", "plug", "Connections"),
			nav(usageHref(), "usage", "chart", "Usage"),
			nav(membersHref(), "members", "people", "Members"),
			nav(activityHref(), "activity", "activity", "Activity"),
			nav(reviewHref(), "review", "lock", "Auto Review"),
			nav(policyHref(), "policy", "settings", "Policy"),
			h.div.attrs(sx(styles.link)).children(
				Avatar(h, { id: me.name, name: me.name, size: "sm", decorative: true }),
				h.span.attrs(sx(styles.label)).children(me.name),
			),
		),
	)
}
