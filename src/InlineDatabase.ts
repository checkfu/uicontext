import { Component } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { DatabaseLayout, DatabaseView } from "./domain/Database.ts"
import { inlineKey, readingDirection } from "./direction/key.ts"
import { InlineDatabaseEvents, InlineDatabaseLogic, InlineDatabaseMessage, InlineDatabaseProps, createEntries, may, viewAfterKey } from "./InlineDatabase.core.ts"
import { Menu } from "./Menu.ts"
import { sx, visuallyHidden } from "./Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke, tracking, weight } from "./tokens.stylex.ts"
import { formatNumber } from "./domain/Format.ts"
import { iconStroke } from "./IconStroke.ts"
import { only } from "./Emit.ts"
import { labels } from "./Locale.ts"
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

export { DatabaseLayout, DatabaseView, InlineDatabaseEvents, InlineDatabaseProps }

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
	timeline: "M2.5 4.5h6M5.5 8h8M3.5 11.5h5.5",
	chart: "M3.5 13V8M8 13V3.5M12.5 13V6.5M2 13.5h12",
	form: "M3.5 2.5h9v11h-9zM5.5 5.5h5M5.5 8h5M5.5 10.5h3",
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
	// in a narrow column the header stays one line: the title gives way, and New is a plus
	heading: { margin: 0, marginInlineStart: `calc(-1 * ${space.xs})`, minWidth: 0, flexShrink: { default: 0, [narrow]: 1 }, maxWidth: { default: "60%", [narrow]: "none" }, fontSize: "inherit" },
	header: { display: "flex", flexWrap: { default: "wrap", [narrow]: "nowrap" }, alignItems: "center", columnGap: { default: space.md, [narrow]: space.sm }, rowGap: space.xs, minHeight: 32 },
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
		letterSpacing: tracking.title,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	titleText: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	linked: { flexShrink: 0, color: color.muted, fontWeight: weight.regular },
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
		letterSpacing: tracking.title,
		outline: { default: "none", ":focus": `${stroke.focus} solid ${color.focusRing}` },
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
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	tabOn: { color: color.fg, backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	icon: { width: 14, height: 14, flexShrink: 0 },
	actions: { display: "flex", flexShrink: 0, alignItems: "center", gap: space.xs },
	plus: { display: { default: "none", [narrow]: "inline" }, fontSize: font.lg, lineHeight: leading.solid },
	createLabel: {
		position: { default: null, [narrow]: "absolute" },
		width: { default: null, [narrow]: 1 },
		height: { default: null, [narrow]: 1 },
		overflow: { default: null, [narrow]: "hidden" },
		clipPath: { default: null, [narrow]: "inset(50%)" },
		whiteSpace: { default: null, [narrow]: "nowrap" },
	},
	createNarrow: { paddingInline: { default: null, [narrow]: space.sm } },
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
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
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
		animationDuration: { default: motion.sweep, "@media (prefers-reduced-motion: reduce)": "0s" },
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

/** A linked view's arrow by the title. */
const LinkedMark = <M>(h: Html.H<M>, source: string | undefined) =>
	source !== undefined && h.span.attrs({ "aria-hidden": "true", ...sx(styles.linked) }).children("↗")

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

export const InlineDatabase = /* @__PURE__ */ Html.component(InlineDatabaseLogic).make({
	// the browser moves focus; the rules ran in the core first
	update: {
		ClickedTitle: ($) => ($.model.renaming ? $.run(HtmlCommand.select(TitleInput, silent)) : $.model),
		// focus goes back to the title, not to the page's start
		PressedTitleKey: ($, { key }) => (key === "Escape" || key === "Enter" ? $.run(HtmlCommand.focus(TitleButton, silent)) : $.model),
		PressedViewKey: ($, { view, key }) => {
			const next = viewAfterKey($.props.views, view, inlineKey(key, readingDirection($.reads)))
			return next === undefined ? $.model : $.run(HtmlCommand.focus(ViewTab.at(next.id), silent))
		},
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
								.attrs({ id: titleId, title: p.linked === undefined ? undefined : t(h, "inlineDatabase.linkedTo", { source: p.linked }), ...sx(styles.heading) })
								.children(
									p.linked !== undefined && h.span.attrs(sx(visuallyHidden)).children(`${t(h, "inlineDatabase.linkedTo", { source: p.linked })}: `),
									may(p, "edit")
										? h.button
												.ref(TitleButton)
												.attrs({ type: "button", title: t(h, "inlineDatabase.rename"), ...sx(styles.titleButton) })
												.on("click", InlineDatabaseMessage.ClickedTitle())
												.children(LinkedMark(h, p.linked), h.span.attrs(sx(styles.titleText)).children(p.title))
										: h.span.attrs(sx(styles.titleButton)).children(LinkedMark(h, p.linked), h.span.attrs(sx(styles.titleText)).children(p.title)),
								),
					p.count !== undefined && h.span.attrs(sx(styles.count)).children(formatNumber(p.count)),
					h.span.attrs(sx(styles.spacer)),
					// in a narrow column the views fold into one menu, so none is cut off
					p.views.length > 1 &&
						h.div.attrs(sx(styles.viewMenu)).children(
							Menu(h, {
								key: "views",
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
						p.openable !== false && h.button
							.attrs({ type: "button", "aria-label": t(h, "inlineDatabase.openTitleAsA", { title: p.title }), title: t(h, "inlineDatabase.openAsAPage"), ...sx(styles.ghost) })
							.on("click", InlineDatabaseMessage.ClickedOpen())
							.children(
								h.svg
									.attrs({ viewBox: "0 0 16 16", "aria-hidden": "true", fill: "none", stroke: "currentColor", "stroke-width": "1.4", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w140, styles.icon) })
									.children(h.path.attr("d", "M9.5 2.5h4v4M13.5 2.5 8 8M12 9.5v4h-9.5v-9.5h4")),
							),
						may(p, "create") &&
							h.button
								.attrs({ type: "button", title: p.create ?? t(h, "inlineDatabase.new"), ...sx(styles.ghost, styles.primary, styles.createNarrow) })
								.on("click", InlineDatabaseMessage.ClickedCreate())
								.children(
									h.span.attrs({ "aria-hidden": "true", ...sx(styles.plus) }).children("+"),
									h.span.attrs(sx(styles.createLabel)).children(p.create ?? t(h, "inlineDatabase.new")),
								),
						// more ways to add one: a row template, or a row the AI writes
						may(p, "create") && (p.createOptions ?? []).length > 0 &&
							Menu(h, {
								key: "create-options",
								props: {
									label: t(h, "inlineDatabase.moreWaysToAdd"),
									entries: createEntries(p, { startFrom: t(h, "inlineDatabase.startFrom"), blank: t(h, "inlineDatabase.blank") }),
									iconOnly: true,
									icon: "chevron",
									emphasis: "ghost",
									size: "sm",
									align: "end",
								},
								onEmit: only({
						RequestedPick: ({ value }) => InlineDatabaseMessage.PickedCreateOption({ option: value }),
						RequestedPickRadio: ({ value }) => InlineDatabaseMessage.PickedStartFrom({ value }),
					}),
							}),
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
