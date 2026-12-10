import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { SplitView } from "../../../../src/SplitView.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke } from "../../../../src/tokens.stylex.ts"
import { christopher, fox, germanLabel, j, longEmail, longTitle, longUrl } from "../_shared/worst-data.ts"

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
	from: { fontSize: font.sm, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	line: { fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	detail: { display: "grid", gap: space.md, paddingBlock: space.md, paddingInline: space.lg },
	title: { margin: 0, fontSize: font.lg, fontWeight: 600, overflowWrap: "anywhere" },
	meta: { margin: 0, fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	body: { margin: 0, fontSize: font.sm, lineHeight: leading.prose, overflowWrap: "anywhere" },
})

// a long subject, an address and a link with nowhere to break, "J" with no subject, Arabic,
// emoji, and 1,284 more messages; Back names a German folder with nowhere to break
const first = [
	{ id: "w1", from: christopher.name, subject: longTitle, body: `Details at ${longUrl}` },
	{ id: "w2", from: longEmail, subject: germanLabel, body: germanLabel },
	{ id: "w3", from: j.name, subject: "", body: "" },
	{ id: "w4", from: "ليلى عبد الله", subject: "تجديد العقد للعام القادم", body: "مرفق شروط التجديد التي ناقشناها أمس." },
	{ id: "w5", from: fox.name, subject: "🎉🎉🎉", body: "🎉" },
]
const mail = [...first, ...Array.from({ length: 1284 }, (_, i) => ({ id: `m${i}`, from: `Customer ${i + 1}`, subject: `Order #${100000 + i}`, body: "Thanks!" }))]

const Message = UiSchema.TaggedEnum({ Opened: { id: Schema.String }, Closed: {} })

export const SplitViewWorstCase = Html.component({
	name: "SplitViewWorstCase",
	model: Schema.Struct({ open: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ open: "w1" }),
	update: { Opened: ($, { id }) => $.evolve({ open: () => id }), Closed: ($) => $.evolve({ open: () => null }) },
	view: (h, model) => {
		const open = mail.find((m) => m.id === model.open)
		return h.div.attrs(sx(styles.box)).children(
			SplitView(h, {
				listLabel: germanLabel,
				detailLabel: "Message",
				backLabel: germanLabel,
				open: open !== undefined,
				onBack: Message.Closed(),
				list: h.ul.attrs(sx(styles.list)).children(
					mail.map((m) =>
						h.li.key(m.id).children(
							h.button.attrs({ type: "button", ...(m.id === model.open ? { "aria-current": "true" } : {}), ...sx(styles.row, m.id === model.open && styles.current) }).on("click", Message.Opened({ id: m.id })).children(
								h.span.attrs({ dir: "auto", ...sx(styles.from) }).children(m.from),
								h.span.attrs({ dir: "auto", ...sx(styles.line) }).children(m.subject === "" ? "(no subject)" : m.subject),
							),
						)),
				),
				detail: open === undefined
					? null
					: h.article.attrs(sx(styles.detail)).children(
						h.h3.attrs({ dir: "auto", ...sx(styles.title) }).children(open.subject === "" ? "(no subject)" : open.subject),
						h.p.attrs({ dir: "auto", ...sx(styles.meta) }).children(open.from),
						open.body === "" ? null : h.p.attrs({ dir: "auto", ...sx(styles.body) }).children(open.body),
					),
			}),
		)
	},
})

export const example = { title: "Worst case" }
