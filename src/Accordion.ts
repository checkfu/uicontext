import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Accordion as KitAccordion, AccordionItem, Collapsible } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "./Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { iconStroke } from "./IconStroke.ts"
import { only } from "./Emit.ts"

// Accordion: sections under headings, each opened and closed by its heading's button, such as the
// questions of a help page or the groups of a long settings form. One open at a time by default, or
// any number with `multiple`. Disclosure is the single one: "Show advanced options".
//
//   Accordion(h, { label: "Billing questions", items, open: model.open,
//     onOpenChange: (open) => Msg.ToggledQuestions({ open }), panel: (item) => answers[item.value] })
//   Disclosure(h, { title: "Advanced", open: model.advanced, onOpenChange: (open) => Msg.ToggledAdvanced({ open }),
//     children: [...] })
//
// The kit's Accordion and Collapsible own the ids, the ARIA and the panel's height while it moves:
// Tab moves between the headings, Enter and Space open and close, and a closed panel is still found by
// the browser's find in page, which opens it.

const styles = stylex.create({
	root: { display: "grid", minInlineSize: 0 },
	boxed: {
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		paddingInline: space.xl,
	},
	item: {
		borderBlockEndWidth: stroke.hairline,
		borderBlockEndStyle: "solid",
		borderBlockEndColor: { default: color.line, ":last-child": "transparent" },
	},
	heading: { margin: 0, fontSize: "inherit", fontWeight: "inherit" },
	trigger: {
		display: "flex",
		alignItems: "center",
		gap: space.lg,
		inlineSize: "100%",
		minBlockSize: { default: `calc(${density.control} + 12px)`, "@media (pointer: coarse)": 48 },
		paddingBlock: space.md,
		paddingInline: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: { default: color.fg, ":disabled": color.muted },
		fontFamily: "inherit",
		fontSize: font.base,
		fontWeight: weight.medium,
		lineHeight: leading.label,
		textAlign: "start",
		cursor: { default: "pointer", ":disabled": "not-allowed" },
		borderRadius: `calc(${corner.control} - 2px)`,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	title: { flexGrow: 1, minInlineSize: 0, overflowWrap: "anywhere" },
	meta: { flexShrink: 0, fontSize: font.sm, fontWeight: weight.regular, color: color.muted, fontVariantNumeric: "tabular-nums" },
	chevron: {
		flexShrink: 0,
		color: color.muted,
		// turns to point at the open panel; with reduced motion it flips at once
		transform: { default: "rotate(0deg)", ":is([data-panel-open] > *)": "rotate(180deg)" },
		transitionProperty: "transform",
		transitionDuration: motion.move,
		transitionTimingFunction: motion.easeInOut,
	},
	panel: {
		// clipped while it moves, with room for a focus ring on the content's edge
		overflow: "clip",
		overflowClipMargin: "4px",
		blockSize: { default: "var(--collapsible-panel-height)", ":is([data-starting-style], [data-ending-style])": 0 },
		// eslint-disable-next-line no-restricted-syntax -- a measured height is the one layout property worth moving: the content below follows it
		transitionProperty: "height",
		transitionDuration: motion.move,
		transitionTimingFunction: motion.easeOut,
		color: color.muted,
		fontSize: font.base,
		lineHeight: leading.prose,
	},
	// content padding sits inside, so the height that moves includes it
	panelInner: { paddingBlockEnd: space.lg, maxInlineSize: "65ch", overflowWrap: "anywhere" },
	disclosureTrigger: {
		inlineSize: "auto",
		minBlockSize: density.control,
		gap: space.sm,
		paddingInline: space.xs,
		marginInline: `calc(${space.xs} * -1)`,
		fontSize: font.sm,
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
	},
	disclosureChevron: { transform: { default: "rotate(-90deg)", ":dir(rtl):not([data-panel-open] > *)": "rotate(90deg)", ":is([data-panel-open] > *)": "rotate(0deg)" } },
	disclosurePanelInner: { paddingBlock: space.sm },
})

const Chevron = <M>(h: Html.H<M>, style?: Style) =>
	h.svg
		.attrs({ width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", ...sx(styles.chevron, style) })
		.children(h.path.attrs({ d: "M4 6l4 4 4-4", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }))

export interface AccordionItemData {
	/** A stable id: what `open` holds. */
	readonly value: string
	/** The heading: the question, the group's name. */
	readonly title: string
	/** A short note at the end of the heading: a count, a status, "Optional". */
	readonly meta?: string | undefined
	/** Can't be opened or closed. */
	readonly disabled?: boolean | undefined
}

export interface AccordionOptions<M, I extends AccordionItemData> {
	/** Names the accordion among others in the same view; needed for more than one. */
	readonly key?: string | undefined
	readonly items: ReadonlyArray<I>
	/** The values of the open items. The caller keeps them and stores what `onOpenChange` asks for. */
	readonly open: ReadonlyArray<string>
	/** Several items open at once; one at a time by default, so opening one closes the others. */
	readonly multiple?: boolean | undefined
	/** The values to keep: store them and pass them back as `open`. */
	readonly onOpenChange: (open: ReadonlyArray<string>) => M
	/** What an open item shows. */
	readonly panel: (item: I) => View.Content<M>
	/** The heading level for the titles, to fit the page's outline; 3 by default. */
	readonly headingLevel?: 2 | 3 | 4 | 5 | 6 | undefined
	/** A bordered box around the items; bare rows with dividers by default. */
	readonly boxed?: boolean | undefined
	/** StyleX styles applied after the accordion's own. */
	readonly style?: Style | undefined
}

export const Accordion = <M, I extends AccordionItemData>(h: Html.H<M>, options: AccordionOptions<M, I>) => {
	const heading = h[`h${options.headingLevel ?? 3}`]
	return KitAccordion(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: { value: options.open, multiple: options.multiple === true, hiddenUntilFound: true },
		onEmit: { Toggled: ({ value }) => options.onOpenChange(value) },
		view: (accordion) =>
			accordion.root(h.div).attrs(sx(styles.root, options.boxed && styles.boxed, options.style)).children(
				options.items.map((item, index) =>
					AccordionItem(h, {
						key: item.value,
						props: { value: item.value, index, disabled: item.disabled === true },
						view: (accordionItem) =>
							accordionItem.root(h.div).attrs(sx(styles.item)).children(
								accordionItem.header(heading).attrs(sx(styles.heading)).children(
									accordionItem.trigger(h.button).attrs({ type: "button", ...sx(styles.trigger) }).children(
										h.span.attrs(sx(styles.title)).children(item.title),
										item.meta === undefined ? null : h.span.attrs(sx(styles.meta)).children(item.meta),
										Chevron(h),
									),
								),
								accordionItem.panel(h.div.attrs(sx(styles.panel)))?.children(h.div.attrs(sx(styles.panelInner)).children(options.panel(item))),
							),
					})),
			),
	})
}

export interface DisclosureOptions<M, C extends View.Input<M, unknown>> {
	/** Names the disclosure among others in the same view; needed for more than one. */
	readonly key?: string | undefined
	/** The button's words: "Advanced options", "Show 3 earlier steps". */
	readonly title: string
	/** Whether it's open. The caller keeps it and stores what `onOpenChange` asks for. */
	readonly open: boolean
	readonly onOpenChange: (open: boolean) => M
	readonly disabled?: boolean | undefined
	/** What it shows when open. */
	readonly children: C
	/** StyleX styles applied after the disclosure's own. */
	readonly style?: Style | undefined
}

/** One section behind a small button, for detail most people skip. */
export const Disclosure = <M, C extends View.Input<M, unknown>>(h: Html.H<M>, options: DisclosureOptions<M, C>) =>
	Collapsible(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: { open: options.open, disabled: options.disabled === true },
		onEmit: only({ Toggled: ({ open }) => options.onOpenChange(open) }),
		view: (collapsible) =>
			collapsible.root(h.div).attrs(sx(styles.root, options.style)).children(
				collapsible.trigger(h.button).attrs({ type: "button", ...sx(styles.trigger, styles.disclosureTrigger) }).children(
					Chevron(h, styles.disclosureChevron),
					h.span.children(options.title),
				),
				collapsible.panel(h.div.attrs(sx(styles.panel)))?.children(h.div.attrs(sx(styles.disclosurePanelInner)).children(options.children)),
			),
	})
