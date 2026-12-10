import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { buttonStyle } from "../../../../src/Button.ts"
import { CopyButton } from "../../../../src/CopyButton.ts"
import { Popover, PopoverTrigger } from "../../../../src/Popover.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space, family } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longTitle, longUrl } from "../_shared/worst-data.ts"

const styles = stylex.create({
	row: { display: "flex", flexWrap: "wrap", justifyContent: "center", gap: space.md },
	content: { display: "grid", gap: space.sm, padding: space.md, inlineSize: 300, maxInlineSize: "100%", boxSizing: "border-box" },
	title: { margin: 0, fontSize: font.base, fontWeight: 600, overflowWrap: "anywhere" },
	text: { margin: 0, fontSize: font.sm, color: color.muted },
	line: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md },
	link: { minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontFamily: family.mono, fontSize: font.xs },
})

const Message = UiSchema.TaggedEnum({ Toggled: { which: Schema.String, open: Schema.Boolean } })

// a title that wraps, a URL with nowhere to break, one long German word on the trigger, and Arabic
// right to left, where the popover lines up with the other edge
export const PopoverWorstCase = Html.component({
	name: "PopoverWorstCase",
	model: Schema.Struct({ open: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ open: null }),
	update: { Toggled: ($, { which, open }) => $.evolve({ open: open ? which : $.model.open === which ? null : $.model.open }) },
	view: (h, { open }) =>
		h.div.attrs(sx(styles.row)).children(
			h.div.children(
				PopoverTrigger(h, { target: "worst-share", style: buttonStyle() }).children(germanLabel),
				Popover(h, {
					id: "worst-share",
					open: open === "share",
					label: "Share this issue",
					onOpenChange: (next) => Message.Toggled({ which: "share", open: next }),
					children: [
						h.div.attrs(sx(styles.content)).children(
							h.p.attrs(sx(styles.title)).children(longTitle),
							h.p.attrs(sx(styles.text)).children("1,284 people in Northwind Industries Holdings can view it."),
							h.div.attrs(sx(styles.line)).children(
								h.span.attrs(sx(styles.link)).children(longUrl),
								CopyButton(h, { props: { value: longUrl, label: "Copy link", accessibleName: "Copy the issue link" } }),
							),
						),
					],
				}),
			),
			h.div.attrs({ dir: "rtl" }).children(
				PopoverTrigger(h, { target: "worst-share-rtl", style: buttonStyle() }).children("مشاركة…"),
				Popover(h, {
					id: "worst-share-rtl",
					open: open === "rtl",
					side: "bottom", align: "end",
					label: "مشاركة هذا التقرير",
					onOpenChange: (next) => Message.Toggled({ which: "rtl", open: next }),
					children: [
						h.div.attrs(sx(styles.content)).children(
							h.p.attrs(sx(styles.title)).children("مشاركة هذا التقرير"),
							h.p.attrs(sx(styles.text)).children("يمكن لأي شخص في مساحة العمل لديه الرابط عرضه."),
						),
					],
				}),
			),
		),
})

export const example = { title: "Worst case", uses: "copy-button" }
