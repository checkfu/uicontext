import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { SampleEmail } from "../../../../src/SampleEmail.ts"
import { only } from "../../../../src/Emit.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longEmail, longTitle, longUrl } from "../_shared/worst-data.ts"

// A forwarded order: a long sender and subject, a URL with no breaks, Arabic, Chinese and German
// labels, an emoji, a value that repeats, and lines long enough to wrap.

const styles = stylex.create({ frame: { display: "grid", gap: space.md, maxInlineSize: "24rem" } })

const body = [
	"---------- Forwarded message ---------",
	`From: ${longEmail}`,
	"",
	`Order: ${longTitle}`,
	"Order number: 2026-000481-DE",
	`${germanLabel}: 1.234.567,89 €`,
	"المبلغ: ٤٥٠ ر.س",
	"订单号: 北京-77821",
	"Gift note: 🎁 Happy birthday!",
	`Track it: ${longUrl}`,
	"Total: 1.234.567,89 €",
	"",
	"This line is long enough to wrap in a narrow panel and still reads as one line of the original email.",
].join("\n")

const Message = UiSchema.TaggedEnum({ Marked: { label: Schema.String, value: Schema.String } })

export const ForwardedOrder = Html.component({
	name: "ForwardedOrderSample",
	model: Schema.Struct({ marked: Schema.Array(Schema.Struct({ label: Schema.String, value: Schema.String })) }),
	message: Message,
}).make({
	init: () => ({ marked: [{ label: "Order number", value: "2026-000481-DE" }] }),
	update: { Marked: ($, { label, value }) => $.evolve({ marked: [...$.model.marked, { label, value }] }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(
			SampleEmail(h, {
				props: { from: longEmail, subject: `Fwd: ${longTitle}`, body, marked: model.marked },
				onEmit: only({ RequestedMark: ({ label, value }) => Message.Marked({ label, value }) }),
			}),
		),
})

export const example = { title: "Forwarded order" }
