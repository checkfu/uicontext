import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Can } from "./domain/Permission.ts"
import { DatabaseLayout, DatabaseView } from "./domain/Database.ts"
import { Menu } from "./Menu.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { direction, inlineKey } from "./Direction.ts"
import { formatNumber } from "./domain/Format.ts"
import { iconStroke } from "./IconStroke.ts"
import { only } from "./Emit.ts"
import { labels, localeSource } from "./Locale.ts"
import { inlineDatabaseLabels } from "./locale/en/inlineDatabase.ts"

const { t } = labels(inlineDatabaseLabels)

// InlineDatabase: a view of records living inside a document. It draws the frame (the collection's
// title, a switcher between its saved views, open and new) and the app draws the records in the
// `view` slot with any record view: Table, Board, Gallery, List or Calendar. It owns no data: a new
// title, another view, a new record or opening it full page are requests.
//
// Inside the Editor, render it in the editor's `databases` slot with the database block's id as
// `block`; the editor places it over that block, and the block grows with it.
//
//   InlineDatabase(h, {
//     key: block.id,
//     props: { block: block.id, title: "Launch tasks", views, view: model.view, count: tasks.length },
//     onEmit: { RequestedView: ({ view }) => Msg.PickedView({ view }), ... },
//     slots: { view: DataGrid(h, { ... }) },
//   })

export { DatabaseLayout, DatabaseView }

export const InlineDatabaseProps = /* @__PURE__ */ Schema.Struct({
	/** the database block's id in the document (or any id unique on the page outside an editor) */
	block: Schema.String,
	/** the collection's name */
	title: Schema.String,
	/** the saved views the switcher offers: an id, a name and a layout each */
	views: Schema.Array(DatabaseView),
	/** the view shown now, by id */
	view: Schema.String,
	/** how many records the view shows */
	count: Schema.optional(Schema.Number),
	/** "edit" renames the collection, "create" adds records; both by default */
	can: Schema.optional(Can(["edit", "create"])),
	/** the add button's words: "New task" */
	create: Schema.optional(Schema.String),
	/** the records are on their way: the view says so instead of looking empty */
	loading: Schema.optional(Schema.Boolean),
	/** what to say when `count` is 0, in place of the view: "No tasks in this view yet" */
	empty: Schema.optional(Schema.String),
})
export type InlineDatabaseProps = typeof InlineDatabaseProps.Type

const InlineDatabaseModel = /* @__PURE__ */ Schema.Struct({ renaming: Schema.Boolean, draft: Schema.String })

const InlineDatabaseMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedTitle: {},
	UpdatedTitleDraft: { value: Schema.String },
	PressedTitleKey: { key: Schema.String },
	BlurredTitle: {},
	ClickedView: { view: Schema.String },
	PickedViewMenu: { view: Schema.String },
	PressedViewKey: { view: Schema.String, key: Schema.String },
	ClickedOpen: {},
	ClickedCreate: {},
})

export const InlineDatabaseEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** show another saved view */
	RequestedView: { block: Schema.String, view: Schema.String },
	/** the person renamed the collection */
	RequestedTitle: { block: Schema.String, title: Schema.String },
	/** open the collection as a page of its own */
	RequestedOpen: { block: Schema.String },
	/** add a new record to the collection */
	RequestedCreate: { block: Schema.String },
})

/** Leaving `can` out allows both. */
const may = (props: InlineDatabaseProps, action: "edit" | "create") => props.can === undefined || props.can.includes(action)

const TitleInput = /* @__PURE__ */ Html.ref("InlineDatabase.title", "input")
const TitleButton = /* @__PURE__ */ Html.ref("InlineDatabase.titleButton", "button")
/** Below this width the views fold into one menu, so none hides off the edge. */
const narrow = "@container inline-database (max-width: 520px)"
const ViewTab = /* @__PURE__ */ Html.ref("InlineDatabase.view", "button")
const silent = () => Component.noop

const icons: Record<DatabaseLayout, string> = {
	table: "M2.5 3.5h11v9h-11zM2.5 6.5h11M2.5 9.5h11M6.5 6.5v6",
	board: "M2.5 3.5h3v9h-3zM6.5 3.5h3v6h-3zM10.5 3.5h3v7.5h-3z",
	gallery: "M2.5 3.5h5v4h-5zM8.5 3.5h5v4h-5zM2.5 8.5h5v4h-5zM8.5 8.5h5v4h-5z",
	list: "M5.5 4.5h8M5.5 8h8M5.5 11.5h8M2.5 4.5h.01M2.5 8h.01M2.5 11.5h.01",
	calendar: "M2.5 4h11v9h-11zM2.5 7h11M5.5 2.5v3M10.5 2.5v3",
}

const sweep = stylex.keyframes({ from: { translate: "-100% 0" }, to: { translate: "340% 0" } })

const styles = stylex.create({
	frame: {
		position: "relative",
		display: "flex",
		flexDirection: "column",
		gap: space.sm,
		paddingBlock: space.md,
		pointerEvents: "auto",
		boxSizing: "border-box",
		minWidth: 0,
		containerType: "inline-size",
		containerName: "inline-database",
	},
	heading: { margin: 0, marginInlineStart: `calc(-1 * ${space.xs})`, minWidth: 0, flexShrink: 0, maxWidth: "60%", fontSize: "inherit" },
	header: { display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: space.md, rowGap: space.xs, minHeight: 32 },
	titleButton: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.sm,
		minWidth: 0,
		maxWidth: "100%",
		height: { default: `calc(${density.control} - 2px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.xs,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.lg,
		fontWeight: weight.semibold,
		letterSpacing: "-0.01em",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	titleText: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	titleInput: {
		boxSizing: "border-box",
		width: "min(320px, 100%)",
		height: `calc(${density.control} - 2px)`,
		paddingInline: space.xs,
		marginInlineStart: `calc(-1 * ${space.xs})`,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: color.hover,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.lg,
		fontWeight: weight.semibold,
		letterSpacing: "-0.01em",
		outline: { default: "none", ":focus": `2px solid ${color.focusRing}` },
	},
	count: { color: color.faint, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	spacer: { flexGrow: 1 },
	viewMenu: { display: { default: "none", [narrow]: "flex" }, minWidth: 0 },
	tabs: {
		display: { default: "flex", [narrow]: "none" },
		alignItems: "center",
		gap: space.xxs,
		minWidth: 0,
		overflowX: "auto",
		scrollbarWidth: "none",
	},
	tab: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.sm,
		flexShrink: 0,
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "pointer",
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	tabOn: { color: color.fg, backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	icon: { width: 14, height: 14, flexShrink: 0 },
	actions: { display: "flex", alignItems: "center", gap: space.xs },
	ghost: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		gap: space.xs,
		height: { default: 28, "@media (pointer: coarse)": density.control },
		minWidth: { default: 28, "@media (pointer: coarse)": density.control },
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	primary: {
		backgroundColor: { default: color.accent, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": `color-mix(in srgb, ${color.accent} 88%, ${color.panel})` } },
		color: { default: color.accentFg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.accentFg } },
		paddingInline: space.md,
	},
	body: { position: "relative", minWidth: 0, overflowX: "auto", borderRadius: corner.control },
	// a thin bar that sweeps over the view's top edge while records load
	loading: {
		position: "absolute",
		zIndex: 1,
		insetInline: 0,
		top: 0,
		height: 2,
		overflow: "hidden",
		backgroundColor: color.line,
	},
	sweep: {
		position: "absolute",
		insetBlock: 0,
		width: "30%",
		backgroundColor: color.info,
		animationName: sweep,
		animationDuration: { default: "1.1s", "@media (prefers-reduced-motion: reduce)": "0s" },
		animationIterationCount: "infinite",
		animationTimingFunction: motion.ease,
	},
	busy: { opacity: 0.55, transitionProperty: "opacity", transitionDuration: motion.base },
	empty: {
		display: "flex",
		flexDirection: "column",
		alignItems: "center",
		gap: space.sm,
		paddingBlock: space.xl,
		paddingInline: space.lg,
		borderWidth: stroke.hairline,
		borderStyle: "dashed",
		borderColor: color.line,
		borderRadius: `calc(${corner.card} - 4px)`,
		color: color.muted,
		fontSize: font.sm,
		textAlign: "center",
	},
	emptyText: { margin: 0 },
})

const LayoutIcon = <M>(h: Html.H<M>, layout: DatabaseLayout) =>
	h.svg
		.attrs({
			viewBox: "0 0 16 16",
			"aria-hidden": "true",
			fill: "none",
			stroke: "currentColor",
			"stroke-width": "1.3",
			"stroke-linecap": "round",
			"stroke-linejoin": "round",
			...sx(styles.icon),
		})
		.children(h.path.attr("d", icons[layout]))

export const InlineDatabase = /* @__PURE__ */ Html.component({
	name: "InlineDatabase",
	props: InlineDatabaseProps,
	model: InlineDatabaseModel,
	message: InlineDatabaseMessage,
	reads: { locale: localeSource, direction },
	events: InlineDatabaseEvents,
	slots: ["view"],
}).make({
	init: () => ({ renaming: false, draft: "" }),
	update: {
		ClickedTitle: ($) =>
			may($.props, "edit")
				? $.evolve({ renaming: true, draft: $.props.title }).run(HtmlCommand.select(TitleInput, silent))
				: $.model,
		UpdatedTitleDraft: ($, { value }) => $.evolve({ draft: value }),
		PressedTitleKey: ($, { key }) => {
			// focus goes back to the title, not to the page's start
			const back = HtmlCommand.focus(TitleButton, silent)
			if (key === "Escape") return $.evolve({ renaming: false }).run(back)
			if (key !== "Enter") return $.model
			const title = $.model.draft.trim()
			const step = $.evolve({ renaming: false }).run(back)
			return title === "" || title === $.props.title ? step : step.emit(InlineDatabaseEvents.RequestedTitle({ block: $.props.block, title }))
		},
		BlurredTitle: ($) => {
			if (!$.model.renaming) return $.model
			const title = $.model.draft.trim()
			const step = $.evolve({ renaming: false })
			return title === "" || title === $.props.title ? step : step.emit(InlineDatabaseEvents.RequestedTitle({ block: $.props.block, title }))
		},
		ClickedView: ($, { view }) =>
			view === $.props.view ? $.model : $.emit(InlineDatabaseEvents.RequestedView({ block: $.props.block, view })),
		PickedViewMenu: ($, { view }) =>
			view === $.props.view || !$.props.views.some((v) => v.id === view)
				? $.model
				: $.emit(InlineDatabaseEvents.RequestedView({ block: $.props.block, view })),
		PressedViewKey: ($, { view, key: pressed }) => {
			const key = inlineKey(pressed, $.reads.direction)
			// the views are one tab stop: the arrow keys move between them and show each
			const views = $.props.views
			const at = views.findIndex((v) => v.id === view)
			const next =
				key === "ArrowRight" ? views[(at + 1) % views.length] : key === "ArrowLeft" ? views[(at - 1 + views.length) % views.length] : key === "Home" ? views[0] : key === "End" ? views.at(-1) : undefined
			if (next === undefined || next.id === view) return $.model
			return $.emit(InlineDatabaseEvents.RequestedView({ block: $.props.block, view: next.id })).run(
				HtmlCommand.focus(ViewTab.at(next.id), silent),
			)
		},
		ClickedOpen: ($) => $.emit(InlineDatabaseEvents.RequestedOpen({ block: $.props.block })),
		ClickedCreate: ($) =>
			may($.props, "create") ? $.emit(InlineDatabaseEvents.RequestedCreate({ block: $.props.block })) : $.model,
	},
	view: (h, model) => {
		const p = h.props
		const titleId = h.id("title")
		const panelId = h.id("panel")
		const current = p.views.find((v) => v.id === p.view)
		const loading = p.loading === true
		return h.section
			.attrs({
				"data-database-for": p.block,
				"aria-labelledby": titleId,
				...sx(styles.frame),
			})
			.children(
				h.div.attrs(sx(styles.header)).children(
					model.renaming
						? h.input
								.ref(TitleInput)
								.attrs({ id: titleId, type: "text", "aria-label": t(h, "inlineDatabase.databaseName"), ...sx(styles.titleInput) })
								.value(model.draft)
								.on("input", ({ value }) => InlineDatabaseMessage.UpdatedTitleDraft({ value }))
								.on("keydown", ({ key }) => (key === "Enter" || key === "Escape" ? InlineDatabaseMessage.PressedTitleKey({ key }) : undefined), {
									// Enter would otherwise go on to click the title button that takes focus back, and reopen the field
									preventDefault: true,
								})
								.on("blur", InlineDatabaseMessage.BlurredTitle())
						: h.h3
								.attrs({ id: titleId, ...sx(styles.heading) })
								.children(
									may(p, "edit")
										? h.button
												.ref(TitleButton)
												.attrs({ type: "button", title: t(h, "inlineDatabase.rename"), ...sx(styles.titleButton) })
												.on("click", InlineDatabaseMessage.ClickedTitle())
												.children(h.span.attrs(sx(styles.titleText)).children(p.title))
										: h.span.attrs(sx(styles.titleButton)).children(h.span.attrs(sx(styles.titleText)).children(p.title)),
								),
					p.count !== undefined && h.span.attrs(sx(styles.count)).children(formatNumber(p.count)),
					h.span.attrs(sx(styles.spacer)),
					// in a narrow column the views fold into one menu, so none is cut off
					p.views.length > 1 &&
						h.div.attrs(sx(styles.viewMenu)).children(
							Menu(h, {
								props: {
									label: current?.label ?? t(h, "inlineDatabase.views"),
									// the views are one choice: the menu marks the one shown, for sight and for screen readers
									entries: [{ _tag: "Radio" as const, group: "view", value: p.view, options: p.views.map((v) => ({ value: v.id, label: v.label })) }],
									emphasis: "ghost",
									size: "sm",
								},
								onEmit: only({
									RequestedPickRadio: ({ value }) => InlineDatabaseMessage.PickedViewMenu({ view: value }),
								}),
							}),
						),
					h.div
						.attrs({ role: "tablist", "aria-label": t(h, "inlineDatabase.titleViews", { title: p.title }), ...sx(styles.tabs) })
						.children(
							...p.views.map((v) => {
								const on = v.id === p.view
								return h.button
									.key(v.id)
									.ref(ViewTab.at(v.id))
									.attrs({
										type: "button",
										role: "tab",
										id: h.id("tab", v.id),
										"aria-controls": panelId,
										"aria-selected": on ? "true" : "false",
										tabindex: on ? "0" : "-1",
										...sx(styles.tab, on && styles.tabOn),
									})
									.on("click", InlineDatabaseMessage.ClickedView({ view: v.id }))
									.on(
										"keydown",
										({ key }) =>
											key === "ArrowRight" || key === "ArrowLeft" || key === "Home" || key === "End"
												? InlineDatabaseMessage.PressedViewKey({ view: v.id, key })
												: undefined,
										{ preventDefault: true },
									)
									.children(LayoutIcon(h, v.layout), v.label)
							}),
						),
					h.div.attrs(sx(styles.actions)).children(
						h.button
							.attrs({ type: "button", "aria-label": t(h, "inlineDatabase.openTitleAsA", { title: p.title }), title: t(h, "inlineDatabase.openAsAPage"), ...sx(styles.ghost) })
							.on("click", InlineDatabaseMessage.ClickedOpen())
							.children(
								h.svg
									.attrs({ viewBox: "0 0 16 16", "aria-hidden": "true", fill: "none", stroke: "currentColor", "stroke-width": "1.4", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w140, styles.icon) })
									.children(h.path.attr("d", "M9.5 2.5h4v4M13.5 2.5 8 8M12 9.5v4h-9.5v-9.5h4")),
							),
						may(p, "create") &&
							h.button
								.attrs({ type: "button", ...sx(styles.ghost, styles.primary) })
								.on("click", InlineDatabaseMessage.ClickedCreate())
								.children(p.create ?? t(h, "inlineDatabase.new")),
					),
				),
				h.div
					.attrs({
						id: panelId,
						role: "tabpanel",
						"aria-labelledby": current === undefined ? titleId : `${titleId} ${h.id("tab", current.id)}`,
						"aria-busy": loading ? "true" : undefined,
						...sx(styles.body),
					})
					.children(
						loading && h.div.attrs({ role: "progressbar", "aria-label": t(h, "inlineDatabase.loadingTitle", { title: p.title }), ...sx(styles.loading) }).children(h.span.attrs(sx(styles.sweep))),
						!loading && p.count === 0 && p.empty !== undefined
							? h.div.attrs(sx(styles.empty)).children(
									h.p.attrs(sx(styles.emptyText)).children(p.empty),
									may(p, "create") &&
										h.button
											.attrs({ type: "button", ...sx(styles.ghost) })
											.on("click", InlineDatabaseMessage.ClickedCreate())
											.children(`+ ${(p.create ?? t(h, "inlineDatabase.new"))}`),
								)
							: h.div.attrs(sx(loading && styles.busy)).children(h.slots.view),
					),
			)
	},
})
