import { Component, UiSchema, type View } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { direction, inlineKey } from "./Direction.ts"
import { initials } from "./domain/Format.ts"
import { Input } from "./FormControls.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { countLabel, labels, localeOf, localeSource } from "./Locale.ts"
import { orgChartLabels } from "./locale/en/orgChart.ts"

const { t } = labels(orgChartLabels)

// OrgChart: who reports to whom: a company's people page, a team directory, the agents under an
// orchestrator. Cards in a top-down tree joined by lines; each with reports has a count to open or
// close it, and the chart starts with `depth` levels shown. In a narrow space it becomes an indented
// list. Search opens the way to every match and marks it; Enter in the field steps through them.
// It's a tree from the keyboard: Up and Down move through the cards shown, Right opens or goes to
// the first report, Left closes or goes to the manager, Home and End, * opens a card's peers, and
// a letter jumps to the next name. Enter opens a person, which the app shows.
//
//   OrgChart(h, { props: { label: "Birchwood", people },
//     onEmit: { RequestedOpen: ({ id }) => Msg.ShowPerson({ id }) } })
//
// `reportsOf` and `chainTo` work on the people alone.

export const OrgPerson = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	title: Schema.String,
	/** Who they report to; null at the top. */
	manager: Schema.NullOr(Schema.String),
	team: Schema.optional(Schema.String),
	/** A small note under the title: a place, "On leave", "Hiring". */
	note: Schema.optional(Schema.String),
	/** A role not filled yet: drawn dashed. */
	open: Schema.optional(Schema.Boolean),
})
export type OrgPerson = typeof OrgPerson.Type

/** Each manager's direct reports, in the order given; the tops under null. */
export const reportsOf = (people: ReadonlyArray<OrgPerson>): ReadonlyMap<string | null, ReadonlyArray<OrgPerson>> => {
	const ids = new Set(people.map((p) => p.id))
	const out = new Map<string | null, Array<OrgPerson>>()
	for (const p of people) {
		// a manager who isn't in the list puts the person at the top
		const m = p.manager !== null && ids.has(p.manager) ? p.manager : null
		out.set(m, [...(out.get(m) ?? []), p])
	}
	return out
}

/** The managers above a person, from the top down, not counting them. */
export const chainTo = (people: ReadonlyArray<OrgPerson>, id: string): ReadonlyArray<string> => {
	const byId = new Map(people.map((p) => [p.id, p]))
	const out: Array<string> = []
	for (let at = byId.get(id)?.manager ?? null; at !== null && byId.has(at) && !out.includes(at); at = byId.get(at)!.manager) out.unshift(at)
	return out
}

/** Everyone under a person, at any depth. */
const countUnder = (tree: ReadonlyMap<string | null, ReadonlyArray<OrgPerson>>, id: string): number =>
	(tree.get(id) ?? []).reduce((n, p) => n + 1 + countUnder(tree, p.id), 0)

export const OrgChartProps = /* @__PURE__ */ Schema.Struct({
	/** What the chart is: "Birchwood". */
	label: Schema.String,
	people: Schema.Array(OrgPerson),
	/** Levels shown at the start: 1 shows the top alone; 2 by default. */
	depth: Schema.optional(Schema.Number),
	/** A person to start on, opened to and picked. */
	value: Schema.optional(Schema.NullOr(Schema.String)),
	/** Starts the ids inside it, unique on the page; "org" by default. */
	id: Schema.optional(Schema.String),
	/** For counts; the browser's by default. */
	locale: Schema.optional(Schema.String),
})
export type OrgChartProps = typeof OrgChartProps.Type

export const OrgChartEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** A person was picked. */
	RequestedChange: { value: Schema.String },
	/** Enter or a double-click on a person. */
	RequestedOpen: { id: Schema.String },
})

const OrgChartMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PressedKey: { key: Schema.String },
	ClickedPerson: { id: Schema.String },
	OpenedPerson: { id: Schema.String },
	ClickedToggle: { id: Schema.String },
	UpdatedQuery: { text: Schema.String },
	PressedQueryKey: { key: Schema.String, shift: Schema.Boolean },
	ClickedExpandAll: {},
	ClickedCollapseAll: {},
})

const Card = /* @__PURE__ */ Html.ref("OrgChart.card", "div")
const silent = () => Component.noop

/** Everyone with reports, down to a depth: what opens at the start. */
const openTo = (tree: ReadonlyMap<string | null, ReadonlyArray<OrgPerson>>, depth: number): ReadonlyArray<string> => {
	const out: Array<string> = []
	const walk = (parent: string | null, level: number) => {
		for (const p of tree.get(parent) ?? []) {
			if (level < depth && (tree.get(p.id) ?? []).length > 0) {
				out.push(p.id)
				walk(p.id, level + 1)
			}
		}
	}
	walk(null, 1)
	return out
}

/** The cards shown, top to bottom and left to right, with their level. */
const shown = (tree: ReadonlyMap<string | null, ReadonlyArray<OrgPerson>>, open: ReadonlySet<string>) => {
	const out: Array<{ readonly person: OrgPerson; readonly level: number }> = []
	const walk = (parent: string | null, level: number) => {
		for (const p of tree.get(parent) ?? []) {
			out.push({ person: p, level })
			if (open.has(p.id)) walk(p.id, level + 1)
		}
	}
	walk(null, 1)
	return out
}

const matches = (people: ReadonlyArray<OrgPerson>, query: string) => {
	const q = query.trim().toLocaleLowerCase()
	return q === "" ? [] : people.filter((p) => `${p.name} ${p.title} ${p.team ?? ""}`.toLocaleLowerCase().includes(q)).map((p) => p.id)
}

const styles = stylex.create({
	// a size container takes no width from its content, so it fills the space it's given
	root: { display: "grid", gap: space.md, inlineSize: "100%", minInlineSize: 0, containerType: "inline-size" },
	bar: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	search: { inlineSize: "min(100%, 18rem)" },
	found: { fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	grow: { flexGrow: 1 },
	action: {
		position: "relative",
		minBlockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "transform, background-color",
		transitionDuration: motion.fast,
	},
	scroll: {
		overflow: "auto",
		overscrollBehavior: "contain",
		maxBlockSize: "70svh",
		padding: space.lg,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.app,
	},
	// a group of peers: a row under their manager when wide, an indented list when narrow
	group: {
		display: { default: "flex", "@container (max-width: 560px)": "grid" },
		justifyContent: "center",
		margin: 0,
		padding: 0,
		paddingBlockStart: { default: 0, "@container (max-width: 560px)": space.xs },
		paddingInlineStart: { default: 0, "@container (max-width: 560px)": space.xl },
		listStyle: "none",
		position: "relative",
		gap: { default: 0, "@container (max-width: 560px)": space.xs },
	},
	top: { paddingBlockStart: 0, paddingInlineStart: 0, inlineSize: { default: "max-content", "@container (max-width: 560px)": "auto" }, marginInline: "auto" },
	node: {
		position: "relative",
		display: "flex",
		flexDirection: "column",
		alignItems: { default: "center", "@container (max-width: 560px)": "stretch" },
		paddingBlockStart: { default: space.lg, "@container (max-width: 560px)": 0 },
		paddingInline: { default: space.sm, "@container (max-width: 560px)": 0 },
	},
	// the lines are drawn as elements of their own, hidden from assistive technology
	// down from a manager to the row of reports
	stem: {
		display: { default: "block", "@container (max-width: 560px)": "none" },
		inlineSize: 0,
		blockSize: space.lg,
		borderInlineStartWidth: stroke.hairline,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.controlLine,
	},
	// across the row, from the first report's middle to the last one's
	join: {
		display: { default: "block", "@container (max-width: 560px)": "none" },
		position: "absolute",
		insetBlockStart: 0,
		insetInlineStart: 0,
		insetInlineEnd: 0,
		borderBlockStartWidth: stroke.hairline,
		borderBlockStartStyle: "solid",
		borderBlockStartColor: color.controlLine,
	},
	joinFirst: { insetInlineStart: "50%" },
	joinLast: { insetInlineEnd: "50%" },
	// down into each card
	drop: {
		display: { default: "block", "@container (max-width: 560px)": "none" },
		position: "absolute",
		insetBlockStart: 0,
		insetInlineStart: "50%",
		blockSize: space.lg,
		borderInlineStartWidth: stroke.hairline,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.controlLine,
	},
	card: {
		position: "relative",
		display: "grid",
		gridTemplateColumns: "auto minmax(0, 1fr)",
		alignItems: "center",
		columnGap: space.sm,
		inlineSize: { default: "13rem", "@container (max-width: 560px)": "auto" },
		boxSizing: "border-box",
		padding: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":is([aria-selected=true])": color.fg },
		borderRadius: corner.card,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		boxShadow: elevation.card,
		cursor: "pointer",
		userSelect: "none",
		textAlign: "start",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transitionProperty: "background-color, border-color",
		transitionDuration: motion.fast,
	},
	vacant: { borderStyle: "dashed", backgroundColor: "transparent", boxShadow: "none" },
	hit: { backgroundColor: `color-mix(in srgb, ${color.warning} 14%, ${color.panel})` },
	avatar: {
		display: "inline-grid",
		placeItems: "center",
		inlineSize: density.control,
		blockSize: density.control,
		borderRadius: "50%",
		backgroundColor: color.raised,
		color: color.fg,
		fontSize: font.xs,
		fontWeight: weight.semibold,
	},
	vacantAvatar: { backgroundColor: "transparent", borderWidth: stroke.hairline, borderStyle: "dashed", borderColor: color.controlLine, color: color.muted },
	text: { display: "grid", minInlineSize: 0 },
	name: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	title: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: font.xs, color: color.muted },
	note: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: font.xs, color: color.faint },
	team: {
		justifySelf: "start",
		marginBlockStart: space.xxs,
		paddingInline: space.xs,
		borderRadius: `calc(${corner.tag} / 2)`,
		backgroundColor: color.raised,
		fontSize: font.xs,
		color: color.muted,
	},
	toggle: {
		position: "relative",
		zIndex: 1,
		display: "inline-flex",
		alignItems: "center",
		gap: space.xxs,
		marginBlockStart: { default: `calc(${space.sm} * -1)`, "@container (max-width: 560px)": space.xxs },
		alignSelf: { default: "center", "@container (max-width: 560px)": "start" },
		minBlockSize: { default: `calc(${density.control} - 10px)`, "@media (pointer: coarse)": 44 },
		minInlineSize: { default: null, "@media (pointer: coarse)": 44 },
		justifyContent: "center",
		paddingInline: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.pill,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		fontSize: font.xs,
		fontVariantNumeric: "tabular-nums",
		cursor: "pointer",
	},
	chevron: { transitionProperty: "transform", transitionDuration: motion.fast, transform: { default: "rotate(-90deg)", ":dir(rtl)": "rotate(90deg)" } },
	chevronOpen: { transform: "none" },
	plain: { unicodeBidi: "plaintext" },
	empty: { margin: 0, fontSize: font.sm, color: color.muted },
})

/** An org chart of cards joined by lines, opened and closed by level, searchable, and a tree from the keyboard. */
export const OrgChart = /* @__PURE__ */ Html.component({
	name: "OrgChart",
	props: OrgChartProps,
	model: Schema.Struct({
		open: Schema.Array(Schema.String),
		focus: Schema.NullOr(Schema.String),
		query: Schema.String,
		hit: Schema.Number,
	}),
	message: OrgChartMessage,
	events: OrgChartEvents,
	reads: { locale: localeSource, direction },
}).make({
	init: ({ props }) => {
		const tree = reportsOf(props.people)
		const start = props.value ?? null
		const open = [...new Set([...openTo(tree, props.depth ?? 2), ...(start === null ? [] : chainTo(props.people, start))])]
		return { open, focus: start ?? tree.get(null)?.[0]?.id ?? null, query: "", hit: 0 }
	},
	update: {
		ClickedPerson: ($, { id }) => $.evolve({ focus: id }).emit(OrgChartEvents.RequestedChange({ value: id })),
		OpenedPerson: ($, { id }) => $.evolve({ focus: id }).emit(OrgChartEvents.RequestedOpen({ id })),
		ClickedToggle: ($, { id }) =>
			$.evolve({ open: $.model.open.includes(id) ? $.model.open.filter((x) => x !== id) : [...$.model.open, id] }),
		ClickedExpandAll: ($) => {
			const tree = reportsOf($.props.people)
			return $.evolve({ open: $.props.people.filter((p) => (tree.get(p.id) ?? []).length > 0).map((p) => p.id) })
		},
		ClickedCollapseAll: ($) => {
			// the focus moves up to a card still shown
			const top = $.model.focus === null ? null : chainTo($.props.people, $.model.focus)[0] ?? $.model.focus
			return $.evolve({ open: [], focus: top })
		},
		UpdatedQuery: ($, { text }) => {
			const found = matches($.props.people, text)
			const open = [...new Set([...$.model.open, ...found.flatMap((id) => chainTo($.props.people, id))])]
			return $.evolve({ query: text, hit: 0, open, focus: found[0] ?? $.model.focus })
		},
		PressedQueryKey: ($, { key, shift }) => {
			const found = matches($.props.people, $.model.query)
			if (key === "Escape") return $.evolve({ query: "", hit: 0 })
			if (key !== "Enter" || found.length === 0) return $.model
			const hit = (($.model.hit + (shift ? -1 : 1)) % found.length + found.length) % found.length
			const id = found[hit]!
			return $.evolve({ hit, focus: id }).run(HtmlCommand.scrollIntoView(Card.at(id), silent, { block: "nearest", inline: "center" }))
		},
		PressedKey: ($, { key }) => {
			const tree = reportsOf($.props.people)
			const open = new Set($.model.open)
			const list = shown(tree, open)
			const at = list.findIndex((x) => x.person.id === $.model.focus)
			const current = list[at]
			const go = (id: string | undefined) =>
				id === undefined ? $.model : $.evolve({ focus: id }).run(HtmlCommand.focus(Card.at(id), silent), HtmlCommand.scrollIntoView(Card.at(id), silent, { block: "nearest", inline: "nearest" }))
			const k = inlineKey(key, $.reads.direction)
			if (k === "ArrowDown") return go(list[Math.min(list.length - 1, at + 1)]?.person.id)
			if (k === "ArrowUp") return go(list[Math.max(0, at - 1)]?.person.id)
			if (k === "Home") return go(list[0]?.person.id)
			if (k === "End") return go(list.at(-1)?.person.id)
			if (current === undefined) return go(list[0]?.person.id)
			const id = current.person.id
			const reports = tree.get(id) ?? []
			if (k === "ArrowRight") {
				if (reports.length === 0) return $.model
				return open.has(id) ? go(reports[0]!.id) : $.evolve({ open: [...$.model.open, id] })
			}
			if (k === "ArrowLeft") {
				if (open.has(id)) return $.evolve({ open: $.model.open.filter((x) => x !== id) })
				return go(current.person.manager ?? undefined)
			}
			if (k === "Enter") return $.emit(OrgChartEvents.RequestedOpen({ id }))
			if (k === " ") return $.emit(OrgChartEvents.RequestedChange({ value: id }))
			if (k === "*") {
				const peers = list.filter((x) => x.person.manager === current.person.manager && (tree.get(x.person.id) ?? []).length > 0).map((x) => x.person.id)
				return $.evolve({ open: [...new Set([...$.model.open, ...peers])] })
			}
			if (k.length === 1 && /\p{L}/u.test(k)) {
				const lower = k.toLocaleLowerCase()
				for (let step = 1; step <= list.length; step++) {
					const next = list[(at + step) % list.length]!
					if (next.person.name.toLocaleLowerCase().startsWith(lower)) return go(next.person.id)
				}
			}
			return $.model
		},
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "org"
		const locale = localeOf(h, props.locale)
		const tree = reportsOf(props.people)
		const open = new Set(model.open)
		const found = matches(props.people, model.query)
		const foundSet = new Set(found)
		const visible = shown(tree, open)
		// one card in the tab order: the focus if it's shown, else the first
		const tabStop = visible.some((x) => x.person.id === model.focus) ? model.focus : visible[0]?.person.id ?? null
		const chevron = (isOpen: boolean) =>
			h.svg.attrs({ viewBox: "0 0 16 16", width: "12", height: "12", fill: "none", "aria-hidden": "true", ...sx(styles.chevron, isOpen && styles.chevronOpen) }).children(
				h.path.attrs({ d: "M4 6l4 4 4-4", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round" }),
			)
		const branch = (parent: string | null, level: number): View.Content<typeof OrgChartMessage.Type> => {
			const peers = tree.get(parent) ?? []
			const list = h.ul
				.attrs({
					role: parent === null ? "tree" : "group",
					id: parent === null ? undefined : `${base}-group-${parent}`,
					"aria-label": parent === null ? props.label : undefined,
					...sx(styles.group, parent === null && styles.top),
				})
			// the keys belong to the tree as a whole; cards bubble them up
			const keyed = parent !== null ? list : list.on("keydown", ({ key }) => (key === "Tab" ? undefined : OrgChartMessage.PressedKey({ key })), { preventDefault: true })
			return keyed.children(
					peers.map((p, i) => {
						const reports = tree.get(p.id) ?? []
						const isOpen = open.has(p.id) && reports.length > 0
						const under = countUnder(tree, p.id)
						const only = peers.length === 1
						const vacant = p.open === true
						return h.li
							.key(p.id)
							.attrs({
								role: "none",
								...sx(styles.node),
							})
							.children(
								parent === null || only ? null : h.span.attrs({ "aria-hidden": "true", ...sx(styles.join, i === 0 && styles.joinFirst, i === peers.length - 1 && styles.joinLast) }),
								parent === null ? null : h.span.attrs({ "aria-hidden": "true", ...sx(styles.drop) }),
								h.div
									.ref(Card.at(p.id))
									.attrs({
										role: "treeitem",
										id: `${base}-${p.id}`,
										"aria-level": String(level),
										"aria-setsize": String(peers.length),
										"aria-posinset": String(i + 1),
										"aria-expanded": reports.length === 0 ? undefined : isOpen ? "true" : "false",
										"aria-owns": isOpen ? `${base}-group-${p.id}` : undefined,
										"aria-selected": model.focus === p.id ? "true" : "false",
										tabindex: tabStop === p.id ? "0" : "-1",
										...sx(styles.card, vacant && styles.vacant, foundSet.has(p.id) && styles.hit),
									})
									.on("click", OrgChartMessage.ClickedPerson({ id: p.id }))
									.on("dblclick", OrgChartMessage.OpenedPerson({ id: p.id }))
									.children(
										h.span.attrs({ "aria-hidden": "true", ...sx(styles.avatar, vacant && styles.vacantAvatar) }).children(vacant ? "+" : initials(p.name)),
										h.span.attrs(sx(styles.text)).children(
											h.span.attrs({ id: `${base}-${p.id}-name`, ...sx(styles.name) }).children(vacant ? t(h, "orgChart.openRoleName", { name: p.name }) : p.name),
											h.span.attrs({ id: `${base}-${p.id}-title`, ...sx(styles.title) }).children(p.title),
											p.note === undefined ? null : h.span.attrs(sx(styles.note)).children(p.note),
											p.team === undefined ? null : h.span.attrs(sx(styles.team)).children(p.team),
										),
									),
								reports.length === 0
									? null
									: h.span
										// for the pointer; keys open and close from the card, so this stays out of the tab order
										.attrs({ "aria-hidden": "true", title: isOpen ? t(h, "orgChart.hideReports") : t(h, "orgChart.showReports"), ...sx(styles.toggle) })
										.on("click", OrgChartMessage.ClickedToggle({ id: p.id }))
										.children(chevron(isOpen), h.span.attrs(sx(styles.plain)).children(countLabel(h, reports.length, "report", locale), under > reports.length ? ` · ${under}` : "")),
								isOpen ? h.span.attrs({ "aria-hidden": "true", ...sx(styles.stem) }) : null,
								isOpen ? branch(p.id, level + 1) : null,
							)
					}),
				)
		}
		return h.section.attrs({ "aria-label": props.label, ...sx(styles.root) }).children(
			h.div.attrs(sx(styles.bar)).children(
				Input(h, { style: styles.search })
					.attrs({ type: "search", "aria-label": t(h, "orgChart.searchLabel", { label: props.label }), placeholder: t(h, "orgChart.searchPeopleTitlesTeams"), autocomplete: "off", "aria-describedby": `${base}-found` })
					.value(model.query)
					.on("input", ({ value }) => OrgChartMessage.UpdatedQuery({ text: value }))
					.on("keydown", ({ key, shift }) => (key === "Enter" || key === "Escape" ? OrgChartMessage.PressedQueryKey({ key, shift }) : undefined)),
				h.span.attrs({ id: `${base}-found`, role: "status", ...sx(styles.found) }).children(
					model.query.trim() === "" ? "" : (found.length === 0 ? t(h, "orgChart.noOneFound") : t(h, "orgChart.minOfFormatcountEnter", { min: Math.min(model.hit + 1, found.length), formatCount: countLabel(h, found.length, "match", locale) })),
				),
				h.span.attrs(sx(styles.grow)),
				h.button.attrs({ type: "button", ...sx(styles.action) }).on("click", OrgChartMessage.ClickedExpandAll()).children(t(h, "orgChart.openAll")),
				h.button.attrs({ type: "button", ...sx(styles.action) }).on("click", OrgChartMessage.ClickedCollapseAll()).children(t(h, "orgChart.closeAll")),
			),
			h.div.attrs(sx(styles.scroll)).children(
				props.people.length === 0 ? h.p.attrs(sx(styles.empty)).children(t(h, "orgChart.noPeopleYet")) : branch(null, 1),
			),
		)
	},
})
