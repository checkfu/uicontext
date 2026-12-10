import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { SplitView } from "../../../../src/SplitView.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke, family } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	// a phone-width frame, so the one-at-a-time layout shows on any screen
	box: { inlineSize: "min(100%, 360px)", blockSize: 360, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel, overflow: "hidden" },
	list: { display: "grid", margin: 0, padding: space.xs, listStyle: "none" },
	row: {
		display: "flex",
		justifyContent: "space-between",
		alignItems: "center",
		gap: space.sm,
		inlineSize: "100%",
		minBlockSize: density.control,
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
	},
	state: { margin: 0, flexShrink: 0, fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	failed: { color: color.danger },
	detail: { display: "grid", gap: space.sm, paddingBlock: space.sm, paddingInline: space.lg },
	title: { margin: 0, fontSize: font.base, fontWeight: 600 },
	log: { margin: 0, padding: space.md, borderRadius: corner.control, backgroundColor: color.app, fontFamily: family.mono, fontSize: font.xs, lineHeight: leading.prose, whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
})

const runs = [
	{ id: "r1", name: "Nightly invoice sync", state: "Failed · 2m 10s", failed: true, log: "02:00:01 Fetching invoices since 4 Dec\n02:00:44 1,208 invoices\n02:02:11 Error: ledger API answered 503 three times\n02:02:11 Run stopped; no rows written" },
	{ id: "r2", name: "Refresh customer health", state: "Done · 48s", failed: false, log: "03:00:00 Scoring 2,940 accounts\n03:00:48 Done: 112 moved to At risk" },
	{ id: "r3", name: "Send trial reminders", state: "Done · 6s", failed: false, log: "09:00:00 38 trials end in 3 days\n09:00:06 38 emails queued" },
]

const Message = UiSchema.TaggedEnum({ Opened: { id: Schema.String }, Closed: {} })

// a phone-width runs list: tapping a run shows its log, Back returns to the list
export const Runs = Html.component({
	name: "SplitRuns",
	model: Schema.Struct({ open: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ open: null }),
	update: { Opened: ($, { id }) => $.evolve({ open: () => id }), Closed: ($) => $.evolve({ open: () => null }) },
	view: (h, model) => {
		const open = runs.find((r) => r.id === model.open)
		return h.div.attrs(sx(styles.box)).children(
			SplitView(h, {
				listLabel: "Runs",
				detailLabel: "Run log",
				backLabel: "Runs",
				open: open !== undefined,
				onBack: Message.Closed(),
				list: h.ul.attrs(sx(styles.list)).children(
					runs.map((r) =>
						h.li.key(r.id).children(
							h.button.attrs({ type: "button", ...sx(styles.row) }).on("click", Message.Opened({ id: r.id })).children(
								h.span.attrs({ dir: "auto" }).children(r.name),
								h.span.attrs(sx(styles.state, r.failed && styles.failed)).children(r.state),
							),
						)),
				),
				detail: open === undefined
					? null
					: h.article.attrs(sx(styles.detail)).children(
						h.h3.attrs({ dir: "auto", ...sx(styles.title) }).children(open.name),
						h.p.attrs(sx(styles.state, open.failed && styles.failed)).children(open.state),
						h.pre.attrs({ tabindex: "0", "aria-label": "Log", ...sx(styles.log) }).children(open.log),
					),
			}),
		)
	},
})

export const example = { title: "One at a time", description: "In a box under 640px wide, a row opens in place of the list, with Back to return.", order: 1 }
