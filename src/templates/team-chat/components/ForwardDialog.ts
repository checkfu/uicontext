import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "../../../Button.ts"
import { Dialog, DialogBody } from "../../../Dialog.ts"
import { FormField, Select, Textarea } from "../../../FormControls.ts"
import { sx } from "../../../Sx.ts"
import { color, font, space, weight } from "../../../tokens.stylex.ts"
import { type Conversation, conversationLabel, forwardTargets } from "../domain/Chat.ts"

// The dialog that forwards a message: where it goes, an optional note, and the message as it
// will be quoted. The caller keeps the choice and sends it.

const styles = stylex.create({
	fields: { display: "flex", flexDirection: "column", gap: space.md },
	note: { minBlockSize: 72 },
	quote: {
		display: "grid", gap: space.xxs, margin: 0, paddingBlock: space.xxs, paddingInlineStart: space.md,
		borderInlineStartWidth: 3, borderInlineStartStyle: "solid", borderInlineStartColor: color.line,
		fontSize: font.sm, color: color.muted,
	},
	quoteName: { color: color.fg, fontWeight: weight.semibold },
	quoteBody: { display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden", whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
})

export const ForwardDialog = <M>(h: Html.H<M>, options: {
	readonly open: boolean
	readonly conversations: ReadonlyArray<Conversation>
	/** the reader, by id: only conversations they're in are offered */
	readonly me: string
	/** the message, as it will be quoted */
	readonly message: { readonly author: string; readonly where: string; readonly body: string } | null
	readonly to: string
	readonly note: string
	readonly error: string | null
	readonly busy: boolean
	readonly onTo: (value: string) => M
	readonly onNote: (value: string) => M
	readonly onConfirm: M
	readonly onClose: M
}) => {
	const { channels, people } = forwardTargets(options.conversations, options.me)
	const group = (label: string, list: ReadonlyArray<Conversation>) =>
		list.length > 0 && h.optgroup.attrs({ label }).children(...list.map((c) => h.option.key(c.id).attrs({ value: c.id }).children(conversationLabel(c))))
	return Dialog(h, {
		key: "forward",
		open: options.open,
		title: "Forward message",
		size: "sm",
		onOpenChange: () => options.onClose,
		children: [
			DialogBody(h, [h.form.attrs({ novalidate: "", ...sx(styles.fields) }).on("submit", options.onConfirm).children(
				FormField(h, { id: "forward-to", label: "To" }, (attrs) =>
					Select(h).attrs({ ...attrs, autofocus: "" }).value(options.to).on("change", ({ value }) => options.onTo(value)).children(
						h.option.attrs({ value: "", disabled: "" }).children("Choose a channel or person"),
						group("Channels", channels),
						group("Direct messages", people),
					)),
				FormField(h, { id: "forward-note", label: "Add a note", optional: true }, (attrs) =>
					Textarea(h, { style: styles.note }).attrs({ ...attrs, rows: "2", dir: "auto" }).value(options.note).on("input", ({ value }) => options.onNote(value))),
				options.message !== null && h.blockquote.attrs(sx(styles.quote)).children(
					h.span.children(h.span.attrs(sx(styles.quoteName)).children(options.message.author), ` in ${options.message.where}`),
					options.message.body.trim() !== "" && h.span.attrs(sx(styles.quoteBody)).children(options.message.body),
				),
				options.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(options.error),
			)]),
		],
		footer: [
			Button(h, { emphasis: "outline" }).on("click", options.onClose).children("Cancel"),
			Button(h, { tone: "primary" }).disabled(options.to === "" || options.busy).on("click", options.onConfirm).children(options.busy ? "Forwarding…" : "Forward"),
		],
	})
}
