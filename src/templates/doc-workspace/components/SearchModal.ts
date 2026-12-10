import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../agent/Agent.ts"
import { buttonStyle } from "../../../Button.ts"
import { Dialog } from "../../../Dialog.ts"
import { Kbd } from "../../../Kbd.ts"
import { Menu, type MenuEntry } from "../../../Menu.ts"
import { sx, liveRegion } from "../../../Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke, weight } from "../../../tokens.stylex.ts"
import { since } from "../../shared/clock.ts"
import { FrameIcon } from "../../../AppFrame.ts"
import { meaningful, noFilters, pathOf, SearchFilters, type SearchHit } from "../domain/Brain.ts"
import { nameOf, people } from "../domain/Doc.ts"
import { GetWorkspace } from "../queries/GetWorkspace.ts"
import { PreviewAnswer } from "../queries/PreviewAnswer.ts"
import { SearchPages } from "../queries/SearchPages.ts"
import { DocWorkspaceRoute, pageRoute } from "../routes.ts"
import { DocsLive } from "../services/Docs.ts"
import { only } from "../../../Emit.ts"
import { localeOf, localeSource } from "../../../Locale.ts"

// Search: a modal over every page, opened with Mod+K or the sidebar's Search. Filters narrow it by
// teamspace, author, kind and date, or to titles only. Before anything is typed it lists recent
// pages. A question gets a short AI answer above the results, and "Ask AI" carries the query to the
// Ask panel. Arrow keys move through the rows from the field, and Enter opens one.

export const SearchModalMessage = UiSchema.TaggedEnum({
	UpdatedQuery: { query: Schema.String },
	PressedFieldKey: { key: Schema.String, shift: Schema.Boolean },
	HoveredRow: { index: Schema.Number },
	ClickedAsk: {},
	ToggledTitleOnly: {},
	PickedFilter: { group: Schema.String, value: Schema.String },
	ClickedClearFilters: {},
	RequestedCloseDialog: {},
})

export const SearchModalEvents = UiSchema.TaggedEnum({
	RequestedClose: {},
	/** the query goes to Ask */
	RequestedAsk: { question: Schema.String },
})

const SearchModalProps = Schema.Struct({ open: Schema.Boolean, now: Schema.String })
type SearchModalProps = typeof SearchModalProps.Type

const SearchModalModel = Schema.Struct({ query: Schema.String, filters: SearchFilters, active: Schema.Number })
type SearchModalModel = typeof SearchModalModel.Type

const Field = Html.ref("SearchModal.field", "input")
const silent = () => Component.noop
const push = (id: string, block: string | null) => Router.push(DocWorkspaceRoute, pageRoute(id, block)).pipe(Command.asNoop)

/** A question rather than words to find: it gets an AI answer above the results. */
export const isQuestion = (query: string) => {
	const q = query.trim().toLowerCase()
	return q.split(/\s+/u).length >= 3 && (q.endsWith("?") || /^(how|what|where|when|who|why|which|can|do|does|is|are|should)\b/u.test(q))
}
const filtered = (filters: SearchFilters) =>
	filters.titleOnly || filters.teamspace !== null || filters.author !== null || filters.type !== null || filters.date !== null

interface Row {
	readonly id: string
	readonly page: string | null
	readonly block: string | null
}

/** The rows Enter and the arrows move through: Ask first while there's a query, then the pages. */
const rowsOf = (model: SearchModalModel, hits: ReadonlyArray<SearchHit>, recent: ReadonlyArray<string>): ReadonlyArray<Row> => [
	...(model.query.trim() === "" ? [] : [{ id: "ask", page: null, block: null }]),
	...(model.query.trim() === "" && !filtered(model.filters)
		? recent.map((page) => ({ id: `recent:${page}`, page, block: null }))
		: hits.map((hit) => ({ id: `hit:${hit.page}`, page: hit.page, block: hit.block }))),
]

const styles = stylex.create({
	dialog: { padding: 0, width: "min(720px, 100%)", maxHeight: "min(640px, 85dvh)", display: "flex", flexDirection: "column", overflow: "hidden" },
	top: { display: "flex", alignItems: "center", gap: space.md, paddingInline: space.xl, minHeight: density.header, flexShrink: 0 },
	field: { flexGrow: 1, minWidth: 0, height: density.field, borderWidth: 0, backgroundColor: "transparent", color: color.fg, fontFamily: "inherit",
		fontSize: font.lg, outline: "none" },
	glass: { color: color.muted, display: "inline-flex", flexShrink: 0 },
	filters: { display: "flex", alignItems: "center", gap: space.xs, paddingInline: space.lg, paddingBottom: space.md, flexShrink: 0,
		overflowX: "auto", scrollbarWidth: "none", borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	chipOn: { backgroundColor: color.selected, color: color.fg },
	list: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", padding: space.sm },
	group: { margin: 0, paddingInline: space.md, paddingTop: space.md, paddingBottom: space.xs, color: color.faint, fontSize: font.xs, fontWeight: weight.medium },
	options: { margin: 0, padding: 0, listStyle: "none" },
	row: {
		display: "grid", gridTemplateColumns: "24px minmax(0, 1fr) auto", columnGap: space.md, rowGap: space.xxs, alignItems: "baseline",
		paddingBlock: space.md, paddingInline: space.md, borderRadius: corner.control, color: color.fg, textDecoration: "none", cursor: "pointer",
		minHeight: { default: 0, "@media (pointer: coarse)": 44 },
	},
	rowActive: { backgroundColor: color.hover },
	icon: { textAlign: "center", fontSize: font.lg, lineHeight: leading.solid },
	title: { minWidth: 0, fontWeight: weight.medium, fontSize: font.base, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	enter: { color: color.faint, fontSize: font.sm, visibility: "hidden" },
	enterOn: { visibility: "visible" },
	path: { gridColumnStart: "2", gridColumnEnd: "4", minWidth: 0, color: color.faint, fontSize: font.xs, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	snippet: { gridColumnStart: "2", gridColumnEnd: "4", minWidth: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body,
		display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" },
	mark: { backgroundColor: "transparent", color: color.fg, fontWeight: weight.semibold },
	ask: { color: color.agent, display: "inline-flex", justifyContent: "center" },
	askTitle: { minWidth: 0, fontWeight: weight.medium, fontSize: font.base, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	askQuery: { color: color.muted, fontWeight: weight.regular },
	answer: { gridColumnStart: "2", gridColumnEnd: "4", display: "grid", gap: space.xs, marginTop: space.xs, padding: space.md, borderRadius: corner.control,
		backgroundColor: color.raised, color: color.fg, fontSize: font.sm, lineHeight: leading.body },
	answerFrom: { color: color.muted, fontSize: font.xs },
	empty: { margin: 0, padding: space.xl, textAlign: "center", color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	foot: { display: { default: "flex", "@media (pointer: coarse)": "none" }, alignItems: "center", gap: space.lg, flexShrink: 0, paddingInline: space.xl, paddingBlock: space.sm,
		borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line, color: color.faint, fontSize: font.xs },
	footKey: { display: "inline-flex", alignItems: "center", gap: space.xs },
	shimmer: { color: color.faint, transitionProperty: "opacity", transitionDuration: motion.base },
})

/** Text with the query's words in bold, as people scan for them. */
const marked = <M>(h: Html.H<M>, text: string, query: string) => {
	const words = query.trim().split(/[^\p{L}\p{N}]+/u).filter(meaningful).map((w) => w.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`))
	if (words.length === 0) return [text]
	const split = new RegExp(`(${words.join("|")})`, "giu")
	const whole = new RegExp(`^(?:${words.join("|")})$`, "iu")
	return text.split(split).filter((part) => part !== "").map((part) => (whole.test(part) ? h.mark.attrs(sx(styles.mark)).children(part) : part))
}

const SearchAgent = Agent.contract({
	component: "SearchModal",
	message: SearchModalMessage,
	id: () => "doc-workspace-search",
	label: () => "Search",
	snapshot: {
		schema: Schema.Struct({ open: Schema.Boolean, query: Schema.String, filters: SearchFilters }),
		from: (model: SearchModalModel, props: SearchModalProps) => ({ open: props.open, query: model.query, filters: model.filters }),
	},
	actions: {
		UpdatedQuery: { description: "Search the workspace for words", enabled: (_m, props) => props.open },
		PickedFilter: { description: "Filter by group (teamspace, author, type, date, sort) to a value, or \"any\"", enabled: (_m, props) => props.open },
		ClickedAsk: { description: "Send the query to Ask AI", enabled: (model, props) => props.open && model.query.trim() !== "" },
	},
})

export const SearchModalNoDeps = Html.component({
	name: "SearchModal",
	props: SearchModalProps,
	model: SearchModalModel,
	message: SearchModalMessage,
	events: SearchModalEvents,
	reads: { locale: localeSource },
	queries: {
		workspace: { query: GetWorkspace, args: () => ({}) },
		hits: {
			query: SearchPages, debounce: "120 millis",
			args: ({ model, props }) => (props.open && (model.query.trim() !== "" || filtered(model.filters)) ? { query: model.query.trim(), filters: model.filters } : undefined),
		},
		preview: { query: PreviewAnswer, debounce: "350 millis", args: ({ model, props }) => (props.open && isQuestion(model.query) ? { question: model.query.trim() } : undefined) },
	},
	restore: false,
}).make({
	init: () => ({ query: "", filters: noFilters, active: 0 }),
	subscriptions: ($) => [SearchAgent($)],
	update: {
		UpdatedQuery: ($, { query }) => $.evolve({ query, active: 0 }),
		HoveredRow: ($, { index }) => $.evolve({ active: index }),
		PressedFieldKey: ($, { key, shift }) => {
			const hits = AsyncResult.isSuccess($.queries.hits) ? $.queries.hits.value : []
			const recent = AsyncResult.isSuccess($.queries.workspace) ? $.queries.workspace.value.recent : []
			const rows = rowsOf($.model, hits, recent)
			if (key === "ArrowDown") return $.evolve({ active: rows.length === 0 ? 0 : ($.model.active + 1) % rows.length })
			if (key === "ArrowUp") return $.evolve({ active: rows.length === 0 ? 0 : ($.model.active - 1 + rows.length) % rows.length })
			if (key !== "Enter") return $.model
			const row = shift && $.model.query.trim() !== "" ? rows[0] : rows[Math.min($.model.active, rows.length - 1)]
			if (row === undefined) return $.model
			if (row.page === null) return $.emit(SearchModalEvents.RequestedAsk({ question: $.model.query.trim() }))
			return $.run(push(row.page, row.block)).emit(SearchModalEvents.RequestedClose())
		},
		ClickedAsk: ($) => ($.model.query.trim() === "" ? $.model : $.emit(SearchModalEvents.RequestedAsk({ question: $.model.query.trim() }))),
		ToggledTitleOnly: ($) => $.evolve({ filters: { ...$.model.filters, titleOnly: !$.model.filters.titleOnly }, active: 0 }).run(HtmlCommand.focus(Field, silent)),
		PickedFilter: ($, { group, value }) => {
			const v = value === "any" ? null : value
			const f = $.model.filters
			const filters: SearchFilters = group === "teamspace" ? { ...f, teamspace: v }
				: group === "author" ? { ...f, author: v }
				: group === "type" ? { ...f, type: v === "page" || v === "wiki" || v === "database" ? v : null }
				: group === "date" ? { ...f, date: v === "week" || v === "month" || v === "year" ? v : null }
				: group === "sort" ? { ...f, sort: value === "edited" || value === "created" ? value : "best" }
				: f
			return $.evolve({ filters, active: 0 })
		},
		ClickedClearFilters: ($) => $.evolve({ filters: noFilters, active: 0 }).run(HtmlCommand.focus(Field, silent)),
		RequestedCloseDialog: ($) => $.emit(SearchModalEvents.RequestedClose()),
	},
	view: (h, model) => {
		const workspace = AsyncResult.isSuccess(h.queries.workspace) ? h.queries.workspace.value : null
		const hits = AsyncResult.isSuccess(h.queries.hits) ? h.queries.hits.value : []
		const loading = h.queries.hits._tag === "Initial" ? model.query.trim() !== "" : h.queries.hits.waiting
		const recent = workspace?.recent ?? []
		const rows = rowsOf(model, hits, recent)
		const active = Math.min(model.active, Math.max(0, rows.length - 1))
		const tree = workspace?.pages ?? []
		const { filters } = model
		const query = model.query.trim()
		const optionId = (i: number) => `search-row-${i}`
		const chip = (label: string, group: string, value: string, options: ReadonlyArray<{ readonly value: string; readonly label: string }>, _on: boolean) =>
			Menu(h, {
				key: group,
				props: { label, emphasis: "ghost", size: "sm", entries: [{ _tag: "Radio", group, value, options }] satisfies ReadonlyArray<MenuEntry> },
				onEmit: only({ RequestedPickRadio: ({ group, value }) => SearchModalMessage.PickedFilter({ group, value }) }),
			})
		const teamspace = workspace?.teamspaces.find((t) => t.id === filters.teamspace)
		const typeLabels: Record<string, string> = { page: "Pages", wiki: "Wiki pages", database: "Databases" }
		const dateLabels: Record<string, string> = { week: "Past week", month: "Past month", year: "Past year" }
		const sortLabels: Record<string, string> = { best: "Best match", edited: "Last edited", created: "Created" }
		const preview = AsyncResult.isSuccess(h.queries.preview) && isQuestion(model.query) && h.queries.preview.value.question === query ? h.queries.preview.value : null
		const previewText = preview?.found === true ? (preview.answer.split("\n")[0] ?? "").replaceAll(/\s*\[\d+\]/gu, "").replaceAll("**", "") : null
		const rowAttrs = (i: number) => ({
			id: optionId(i), role: "option" as const, "aria-selected": `${i === active}` as const, ...sx(styles.row, i === active && styles.rowActive),
		})
		const pageRow = (i: number, page: string, block: string | null, title: string, icon: string | undefined, path: string, snippet: string | null, meta: string | null) =>
			h.li.key(`${page}`).children(
				h.a.attrs({ ...rowAttrs(i), href: DocWorkspaceRoute.print(pageRoute(page, block)), tabindex: "-1" })
					.on("pointermove", SearchModalMessage.HoveredRow({ index: i }))
					.children(
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(icon ?? "📄"),
						h.span.attrs(sx(styles.title)).children(marked(h, title || "Untitled", query)),
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.enter, i === active && styles.enterOn) }).children("↵"),
						(path !== "" || meta !== null) && h.span.attrs(sx(styles.path)).children([path, meta].filter((x) => x !== null && x !== "").join(" · ")),
						snippet !== null && snippet !== "" && h.span.attrs(sx(styles.snippet)).children(marked(h, snippet, query)),
					),
			)
		const offset = query === "" ? 0 : 1
		return Dialog(h, {
			open: h.props.open,
			onOpenChange: () => SearchModalMessage.RequestedCloseDialog(),
			title: "Search",
			hideTitle: true,
			instant: true,
			size: "lg",
			style: styles.dialog,
			children: [
				h.div.attrs(sx(styles.top)).children(
					h.span.attrs(sx(styles.glass)).children(FrameIcon(h, "search", 18)),
					h.input.ref(Field).attrs({
						type: "search", "aria-label": "Search pages", placeholder: "Search or ask a question…", autocomplete: "off", spellcheck: "false",
						role: "combobox", "aria-expanded": "true", "aria-controls": "search-rows", "aria-activedescendant": rows.length === 0 ? undefined : optionId(active),
						autofocus: "", ...sx(styles.field),
					}).value(model.query)
						.on("input", ({ value }) => SearchModalMessage.UpdatedQuery({ query: value }))
						.on("keydown", ({ key, shift }) => (key === "ArrowDown" || key === "ArrowUp" || key === "Enter" ? SearchModalMessage.PressedFieldKey({ key, shift }) : undefined), { preventDefault: true }),
					h.span.attrs({ role: "status", ...sx(liveRegion.quiet, styles.shimmer) }).children(loading ? "Searching…" : null),
				),
				h.div.attrs({ role: "group", "aria-label": "Filters", ...sx(styles.filters) }).children(
					chip(`Sort: ${sortLabels[filters.sort]}`, "sort", filters.sort, [{ value: "best", label: "Best match" }, { value: "edited", label: "Last edited" }, { value: "created", label: "Created" }], filters.sort !== "best"),
					h.button.attrs({ type: "button", "aria-pressed": `${filters.titleOnly}`, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" }), filters.titleOnly && styles.chipOn) })
						.on("click", SearchModalMessage.ToggledTitleOnly()).children("Title only"),
					chip(filters.author === null ? "Created by" : `By ${nameOf(filters.author)}`, "author", filters.author ?? "any",
						[{ value: "any", label: "Anyone" }, ...people.filter((p) => p.kind === "person").map((p) => ({ value: p.id, label: p.name }))], filters.author !== null),
					chip(teamspace === undefined ? "Teamspace" : `${teamspace.icon} ${teamspace.name}`, "teamspace", filters.teamspace ?? "any",
						[{ value: "any", label: "All teamspaces" }, ...(workspace?.teamspaces ?? []).map((t) => ({ value: t.id, label: `${t.icon} ${t.name}` }))], teamspace !== undefined),
					chip(filters.type === null ? "Type" : typeLabels[filters.type]!, "type", filters.type ?? "any",
						[{ value: "any", label: "Everything" }, { value: "page", label: "Pages" }, { value: "wiki", label: "Wiki pages" }, { value: "database", label: "Databases" }], filters.type !== null),
					chip(filters.date === null ? "Date" : dateLabels[filters.date]!, "date", filters.date ?? "any",
						[{ value: "any", label: "Any time" }, { value: "week", label: "Past week" }, { value: "month", label: "Past month" }, { value: "year", label: "Past year" }], filters.date !== null),
					filtered(filters) && h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).on("click", SearchModalMessage.ClickedClearFilters()).children("Clear"),
				),
				h.div.attrs({ id: "search-rows", role: "listbox", "aria-label": "Results", ...sx(styles.list) }).children(
					query !== "" && h.ul.attrs({ role: "presentation", ...sx(styles.options) }).children(
						h.li.key("ask").attrs({ ...rowAttrs(0) }).on("click", SearchModalMessage.ClickedAsk()).on("pointermove", SearchModalMessage.HoveredRow({ index: 0 })).children(
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.ask) }).children(FrameIcon(h, "spark", 16)),
							h.span.attrs(sx(styles.askTitle)).children("Ask AI ", h.span.attrs(sx(styles.askQuery)).children(`“${query}”`)),
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.enter, styles.enterOn) }).children(Kbd(h, "shift+enter")),
							previewText !== null && preview !== null && h.span.attrs(sx(styles.answer)).children(
								h.span.children(previewText),
								h.span.attrs(sx(styles.answerFrom)).children(`From ${[...new Set(preview.sources.map((s) => s.title))].slice(0, 3).join(", ")}`),
							),
						),
					),
					query === "" && !filtered(filters)
						? [
							h.h3.key("recent-head").attrs(sx(styles.group)).children(recent.length === 0 ? "No recent pages" : "Recent"),
							h.ul.key("recent").attrs({ role: "presentation", ...sx(styles.options) }).children(recent.map((page, i) => {
								const found = tree.find((p) => p.id === page)
								const info = workspace?.info[page]
								return pageRow(i, page, null, found?.title ?? "", found?.icon, pathOf(tree, page), null, info === undefined ? null : `Edited ${since(info.editedAt, h.props.now, localeOf(h, undefined) ?? "en-US")}`)
							})),
						]
						: [
							h.h3.key("hits-head").attrs(sx(styles.group)).children(hits.length === 0 ? "" : "Best matches"),
							h.ul.key("hits").attrs({ role: "presentation", ...sx(styles.options) }).children(hits.map((hit, i) =>
								pageRow(i + offset, hit.page, hit.block, hit.title, hit.icon, hit.path, hit.snippet, null))),
							!loading && hits.length === 0 && h.p.key("none").attrs(sx(styles.empty)).children(
								filtered(filters) ? "No pages match these filters. Clear a filter, or ask AI instead." : "No pages match. Try other words, or ask AI instead."),
						],
				),
				h.div.attrs({ "aria-hidden": "true", ...sx(styles.foot) }).children(
					h.span.attrs(sx(styles.footKey)).children(Kbd(h, "up"), Kbd(h, "down"), "to move"),
					h.span.attrs(sx(styles.footKey)).children(Kbd(h, "enter"), "to open"),
					h.span.attrs(sx(styles.footKey)).children(Kbd(h, "shift+enter"), "to ask AI"),
					h.span.attrs(sx(styles.footKey)).children(Kbd(h, "escape"), "to close"),
				),
			],
		})
	},
})

/** Search with its queries, over the root's `Docs`. */
export const SearchModal = SearchModalNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetWorkspace.layer, SearchPages.layer, PreviewAnswer.layer).pipe(Layer.provide(DocsLive)),
))
