import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { middleTruncate } from "../../../../src/domain/Format.ts"
import { sx } from "../../../../src/Sx.ts"
import { Tip, TipGroup } from "../../../../src/Tip.ts"
import { color, corner, density, font, space, stroke } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	list: {
		margin: 0,
		padding: space.xs,
		listStyle: "none",
		inlineSize: "min(100%, 20rem)",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
	},
	file: {
		display: "flex",
		alignItems: "center",
		inlineSize: "100%",
		minBlockSize: { default: 32, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderRadius: corner.tag,
		color: color.fg,
		fontSize: font.sm,
		textDecoration: "none",
		whiteSpace: "nowrap",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
})

const files = [
	"Q3 Board Deck — FINAL (revised) v12 [approved by legal].pdf",
	"IMG_20250914_183022_HDR_portrait_edited_edited.HEIC",
	"pricing.md",
]

const Message = UiSchema.TaggedEnum({ RequestedOpenTip: { file: Schema.String }, RequestedCloseTip: { file: Schema.String } })

// a long name is cut from the middle so the extension stays; the tip shows the whole name, below
export const Attachments = Html.component({
	name: "Attachments",
	model: Schema.Struct({ tip: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ tip: null }),
	update: {
		RequestedOpenTip: ($, { file }) => $.evolve({ tip: file }),
		RequestedCloseTip: ($, { file }) => ($.model.tip === file ? $.evolve({ tip: null }) : $.model),
	},
	view: (h, { tip }) =>
		TipGroup(h, () =>
			h.ul.attrs({ "aria-label": "Attachments", ...sx(styles.list) }).children(
				files.map((file) => {
					const shown = middleTruncate(file, 34)
					const link = h.a.attrs({ href: `#${encodeURIComponent(file)}`, ...sx(styles.file) })
					return h.li.key(file).children(
						shown === file
							? link.children(file)
							: Tip(h, {
									key: file,
									open: tip === file,
									text: file,
									side: "bottom",
									// the link is named by the words it shows, as voice control needs; the full name
									// is its description
									describesTrigger: true,
									onOpenChange: (open) => (open ? Message.RequestedOpenTip({ file }) : Message.RequestedCloseTip({ file })),
									trigger: (tooltip) => tooltip.trigger(link).children(shown),
								}),
					)
				}),
			),
		),
})

export const example = {
	title: "Full name of a cut-off file",
	description: "Only the names cut short get a tip. It sits below, and the link's label is the whole name.",
	order: 1,
	uses: "domain",
}
