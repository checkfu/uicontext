import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Menu } from "./Menu.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, font, leading, motion, space, weight, stroke } from "./tokens.stylex.ts"
import { only } from "./Emit.ts"
import { labels, localeSource } from "./Locale.ts"
import { breadcrumbsLabels } from "./locale/en/breadcrumbs.ts"

const { t } = labels(breadcrumbsLabels)

// Breadcrumbs: where a page sits, from the top of its tree down to it. Each step opens its page
// (a real link when it has `href`); the last is the page itself. A long trail keeps its first step
// and its last two and folds the rest into "…", a menu of the hidden steps. Feed it `trailOf(pages,
// current)` from PageTree, so the trail always matches the tree.
//
//   Breadcrumbs(h, { props: { trail: trailOf(pages, model.current) }, onEmit: { RequestedOpen: ({ id }) => ... } })

export const BreadcrumbStep = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	/** an emoji */
	icon: Schema.optional(Schema.String),
	href: Schema.optional(Schema.String),
})
export type BreadcrumbStep = typeof BreadcrumbStep.Type

export const BreadcrumbsProps = /* @__PURE__ */ Schema.Struct({
	/** the steps from the top to the current page, which is last */
	trail: Schema.Array(BreadcrumbStep),
	/** the landmark's name: "Breadcrumb" */
	label: Schema.optional(Schema.String),
	/** the most steps shown before the middle folds into "…" (4) */
	max: Schema.optional(Schema.Number),
})
export type BreadcrumbsProps = typeof BreadcrumbsProps.Type

const BreadcrumbsMessage = /* @__PURE__ */ UiSchema.TaggedEnum({ ClickedStep: { id: Schema.String } })

export const BreadcrumbsEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** a step without a link, or a folded one, was chosen */
	RequestedOpen: { id: Schema.String },
})

/** The steps shown, with the folded middle as null: first, …, the last `max - 2`. */
export const foldTrail = <A>(trail: ReadonlyArray<A>, max: number): ReadonlyArray<A | null> => {
	const keep = Math.max(3, max)
	if (trail.length <= keep) return trail
	return [trail[0]!, null, ...trail.slice(trail.length - (keep - 2))]
}

const narrow = "@container (max-width: 480px)"

const styles = stylex.create({
	// as wide as its row, even where a grid centers its items: sized to its words, a long trail would
	// run off a phone before its steps fold
	nav: { minWidth: 0, justifySelf: "stretch" },
	list: { display: "flex", alignItems: "center", gap: space.xxs, minWidth: 0, margin: 0, padding: 0, listStyle: "none" },
	// a step above keeps its icon and a few letters before it folds into an ellipsis; in a narrow row
	// it gives up more (an eighth of the trail at most), so a long trail never runs off the screen
	// a finger needs a whole target, so on a touch screen a step keeps the control height across
	item: { display: "flex", alignItems: "center", gap: space.xxs, flexShrink: 4, minWidth: { default: "min(64px, 12.5%)", "@media (pointer: coarse)": `max(${density.control}, min(64px, 12.5%))` } },
	// the page itself keeps the room: the steps above shrink four times as fast. Shrink factors stay
	// whole (a factor under 1 left alone shrinks only part of the way), and the cap sits on the step
	// inside, since a max-width on the item would hold it at the cap in a narrow row
	itemLast: { flexShrink: 1, minWidth: "min(8rem, 50%)" },
	// the folded steps are one fixed button: as wide as it is, with no room to spare after it
	itemFolded: { flexShrink: 0, minWidth: "auto" },
	step: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.sm,
		minWidth: { default: 0, "@media (pointer: coarse)": density.control },
		maxWidth: 180,
		height: { default: `calc(${density.control} - 6px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.sm,
		textDecoration: "none",
		whiteSpace: "nowrap",
		cursor: "pointer",
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	current: { color: { default: color.fg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, fontWeight: weight.medium, cursor: "default", backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "transparent" } }, maxWidth: 320 },
	icon: { flexShrink: 0, fontSize: font.base, lineHeight: leading.solid },
	label: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" },
	// in a narrow container a step above with an icon shows only the icon, rather than two letters of
	// its name; the name stays for screen readers and in the title
	iconOnly: {
		position: { default: "static", [narrow]: "absolute" },
		width: { default: "auto", [narrow]: 1 },
		height: { default: "auto", [narrow]: 1 },
		clipPath: { default: "none", [narrow]: "inset(50%)" },
		textOverflow: { default: "ellipsis", [narrow]: "clip" },
		whiteSpace: "nowrap",
	},
	itemIcon: { minWidth: { default: "min(64px, 20%)", [narrow]: "auto" } },
	sep: { flexShrink: 0, color: color.faint, opacity: 0.7, fontSize: font.sm, userSelect: "none" },
})

export const Breadcrumbs = /* @__PURE__ */ Html.component({
	name: "Breadcrumbs",
	props: BreadcrumbsProps,
	model: Schema.Struct({}),
	message: BreadcrumbsMessage,
	events: BreadcrumbsEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({}),
	update: {
		ClickedStep: ($, { id }) => $.emit(BreadcrumbsEvents.RequestedOpen({ id })),
	},
	view: (h) => {
		const p = h.props
		const shown = foldTrail(p.trail, p.max ?? 4)
		const hidden = p.trail.slice(1, p.trail.length - (shown.length - 2))
		const last = p.trail.at(-1)
		const inner = (step: BreadcrumbStep, above: boolean) => [
			step.icon !== undefined && h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(step.icon),
			h.span.attrs(sx(styles.label, above && step.icon !== undefined && styles.iconOnly)).children(step.label),
		]
		return h.nav.attrs({ "aria-label": p.label ?? t(h, "breadcrumbs.breadcrumb"), ...sx(styles.nav) }).children(
			h.ol.attrs(sx(styles.list)).children(
				...shown.map((step, index) => {
					const isLast = step !== null && step.id === last?.id && index === shown.length - 1
					const sep = index > 0 && h.span.attrs({ "aria-hidden": "true", ...sx(styles.sep) }).children("/")
					if (step === null) {
						return h.li.key("folded").attrs(sx(styles.item, styles.itemFolded)).children(
							sep,
							Menu(h, {
								props: {
									label: t(h, "breadcrumbs.lengthMore", { length: hidden.length }),
									iconOnly: true,
									icon: "…",
									emphasis: "ghost",
									size: "xs",
									entries: hidden.map((s) => ({ _tag: "Item", value: s.id, label: s.icon === undefined ? s.label : `${s.icon} ${s.label}` })),
								},
								onEmit: only({
									RequestedPick: ({ value }) => BreadcrumbsMessage.ClickedStep({ id: value }),
								}),
							}),
						)
					}
					const link = isLast
						? h.span.attrs({ "aria-current": "page", title: step.label, ...sx(styles.step, styles.current) }).children(...inner(step, false))
						: step.href !== undefined
							? h.a.attrs({ href: step.href, title: step.label, ...sx(styles.step) }).children(...inner(step, true))
							: h.button
									.attrs({ type: "button", title: step.label, ...sx(styles.step) })
									.on("click", BreadcrumbsMessage.ClickedStep({ id: step.id }))
									.children(...inner(step, true))
					return h.li.key(step.id).attrs(sx(styles.item, isLast ? styles.itemLast : step.icon !== undefined && styles.itemIcon)).children(sep, link)
				}),
			),
		)
	},
})
