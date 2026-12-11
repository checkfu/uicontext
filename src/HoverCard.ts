import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { PreviewCard } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { motionStyles } from "./Motion.ts"
import { type Style, sx } from "./Sx.ts"
import { color, corner, elevation, font, leading, space, stroke, weight } from "./tokens.stylex.ts"
import { only } from "./Emit.ts"

// HoverCard: a preview of what a link leads to, shown while the pointer rests on it or keyboard focus
// lands on it: a person behind an @mention, an issue behind "ENG-142", a pull request, a customer.
// It never holds anything the link's own page doesn't, since touch screens and screen readers follow
// the link instead.
//
// One card serves every link in a view: mark each with `link(builder, id)`, and draw the card for the
// id that comes back as `state.target`.
//
//   HoverCard(h, {
//     state: model.preview, onStateChange: (preview) => Msg.ChangedPreview({ preview }),
//     card: (id) => PersonSummary(h, people[id]),
//     view: (link) => h.p.children("Thanks ", link(h.a.attr("href", "/people/ada"), "ada").children("@Ada"), "!"),
//   })
//
// The kit's PreviewCard owns the timing: it opens after the pointer rests 600ms (a neighbour opens at
// once while one is showing), forgives a diagonal trip from the link to the card, and closes on
// Escape or when the pointer and focus have both left.

export const HoverCardState = /* @__PURE__ */ Schema.Struct({
	open: Schema.Boolean,
	/** the id of the link it's open for */
	target: Schema.NullOr(Schema.String),
})
export type HoverCardState = typeof HoverCardState.Type

export const hoverCardClosed: HoverCardState = { open: false, target: null }

const styles = stylex.create({
	contents: { display: "contents" },
	positioner: { zIndex: 50 },
	popup: {
		boxSizing: "border-box",
		inlineSize: "min(320px, calc(100vw - 16px))",
		padding: space.lg,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.popover,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.menu,
		fontSize: font.base,
		lineHeight: leading.body,
		outline: "none",
	},
	link: {
		color: "inherit",
		fontWeight: weight.medium,
		textDecorationLine: "underline",
		textDecorationColor: { default: color.lineStrong, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg }, ":is([data-popup-open])": color.fg },
		textDecorationThickness: 1,
		textUnderlineOffset: 3,
		borderRadius: corner.tag,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
})

/** Makes an `a` builder a link that opens the card, with the id `state.target` will hold. */
export type HoverCardLink = <B extends View.PartTarget<"a">>(builder: B, id: string, style?: Style) => ReturnType<B["attr"]>

export interface HoverCardOptions<M, C extends View.Content<M>> {
	/** Names the card among others in the same view; needed for more than one. */
	readonly key?: string | undefined
	readonly state: HoverCardState
	readonly onStateChange: (state: HoverCardState) => M
	/** What the card shows for the link with this id. */
	readonly card: (target: string) => View.Content<M>
	/** Draws the page; `link(h.a.attr("href", …), id)` marks a link that opens the card. */
	readonly view: (link: HoverCardLink) => C
	/** Where the card sits; below the link by default. */
	readonly side?: "top" | "bottom" | undefined
	/** Milliseconds the pointer rests before it opens; 600 by default. */
	readonly delay?: number | undefined
	/** StyleX styles for the card, after its own: a wider one for a pull request. */
	readonly style?: Style | undefined
}

/** A card that previews what links lead to. */
export const HoverCard = <M, C extends View.Content<M>>(h: Html.H<M>, options: HoverCardOptions<M, C>) => {
	const { state } = options
	return PreviewCard(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: { open: state.open, triggerId: state.target, side: options.side ?? "bottom", align: "start", sideOffset: 6 },
		onEmit: only({
			RequestedOpen: ({ triggerId }) => options.onStateChange({ open: true, target: triggerId }),
			RequestedClose: () => options.onStateChange({ ...state, open: false }),
		}),
		view: (previewCard) => {
			const link: HoverCardLink = (builder, id, style) =>
				previewCard
					.trigger({ element: builder.attr("id", id) as typeof builder, ...(options.delay === undefined ? {} : { delay: options.delay }) })
					.attrs(sx(styles.link, style))
			return h.div.attrs(sx(styles.contents)).children(
				options.view(link),
				previewCard.portal(h.div)?.children(
					previewCard.positioner(h.div.attrs(sx(styles.positioner))).children(
						previewCard.popup(h.div.attrs(sx(motionStyles.popup, styles.popup, options.style))).children(state.target === null ? null : options.card(state.target)),
					),
				),
			)
		},
	})
}
