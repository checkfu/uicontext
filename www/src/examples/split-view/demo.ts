import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { SplitView } from "../../../../src/SplitView.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	box: { inlineSize: "100%", blockSize: 420, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel, overflow: "hidden" },
	list: { display: "grid", margin: 0, padding: space.xs, listStyle: "none" },
	row: {
		display: "grid",
		gap: space.xxs,
		inlineSize: "100%",
		minBlockSize: density.control,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
	},
	current: { backgroundColor: color.selected },
	top: { display: "flex", justifyContent: "space-between", gap: space.sm, fontSize: font.sm, fontWeight: 600 },
	time: { flexShrink: 0, fontSize: font.xs, fontWeight: 400, color: color.muted, fontVariantNumeric: "tabular-nums" },
	subject: { fontSize: font.sm, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	preview: { fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	detail: { display: "grid", gap: space.md, paddingBlock: space.md, paddingInline: space.lg },
	title: { margin: 0, fontSize: font.lg, fontWeight: 600, textWrap: "balance" },
	meta: { margin: 0, fontSize: font.sm, color: color.muted },
	body: { margin: 0, fontSize: font.sm, lineHeight: leading.prose, whiteSpace: "pre-line" },
	empty: { display: "grid", placeItems: "center", blockSize: "100%", padding: space.lg },
})

const mail = [
	{ id: "m1", from: "Priya Raman", time: "09:42", subject: "Renewal terms for next year", preview: "Attached are the renewal terms we discussed.", body: "Hi,\n\nThanks for the call yesterday. Attached are the renewal terms we discussed: 50 seats on the annual plan, with the onboarding credit carried over.\n\nCould you sign by Friday so finance can close the quarter?\n\nPriya" },
	{ id: "m2", from: "Tomás García", time: "08:15", subject: "Can't export reports since this morning", preview: "Every CSV export fails with “Something went wrong”.", body: "Every CSV export fails with “Something went wrong”. We need the monthly report for a board meeting at 2pm.\n\nTomás" },
	{ id: "m3", from: "Wei Chen", time: "Yesterday", subject: "Invoice INV-20419 paid", preview: "Payment of $4,800.00 went out this morning.", body: "Payment of $4,800.00 went out this morning by bank transfer. Remittance advice attached.\n\nWei" },
	{ id: "m4", from: "Lena Fischer", time: "Mon", subject: "Moving our standup to Thursdays", preview: "From next week, Thursdays at 10:00.", body: "From next week the support standup moves to Thursdays at 10:00, same room.\n\nLena" },
]

const Message = UiSchema.TaggedEnum({ Opened: { id: Schema.String }, Closed: {} })

// a help desk inbox: the list beside the open message; narrow, one at a time
export const Inbox = Html.component({
	name: "SplitInbox",
	model: Schema.Struct({ open: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ open: "m1" }),
	update: { Opened: ($, { id }) => $.evolve({ open: () => id }), Closed: ($) => $.evolve({ open: () => null }) },
	view: (h, model) => {
		const open = mail.find((m) => m.id === model.open)
		return h.div.attrs(sx(styles.box)).children(
			SplitView(h, {
				listLabel: "Inbox",
				detailLabel: "Message",
				backLabel: "Inbox",
				open: open !== undefined,
				onBack: Message.Closed(),
				list: h.ul.attrs(sx(styles.list)).children(
					mail.map((m) =>
						h.li.key(m.id).children(
							h.button.attrs({ type: "button", ...(m.id === model.open ? { "aria-current": "true" } : {}), ...sx(styles.row, m.id === model.open && styles.current) }).on("click", Message.Opened({ id: m.id })).children(
								h.span.attrs(sx(styles.top)).children(h.span.attrs({ dir: "auto" }).children(m.from), h.span.attrs(sx(styles.time)).children(m.time)),
								h.span.attrs({ dir: "auto", ...sx(styles.subject) }).children(m.subject),
								h.span.attrs({ dir: "auto", ...sx(styles.preview) }).children(m.preview),
							),
						)),
				),
				detail: open === undefined
					? h.p.attrs(sx(styles.empty, styles.meta)).children("Pick a message to read it.")
					: h.article.attrs(sx(styles.detail)).children(
						h.h3.attrs({ dir: "auto", ...sx(styles.title) }).children(open.subject),
						h.p.attrs(sx(styles.meta)).children(`${open.from} · ${open.time}`),
						h.p.attrs({ dir: "auto", ...sx(styles.body) }).children(open.body),
					),
			}),
		)
	},
})

export const example = { title: "Inbox and message" }
