import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "../../../Button.ts"
import { Checkbox } from "../../../Checkbox.ts"
import { Dialog, DialogBody } from "../../../Dialog.ts"
import { FormField, Input, Textarea } from "../../../FormControls.ts"
import { sx } from "../../../Sx.ts"
import { color, font, space } from "../../../tokens.stylex.ts"
import { channelNameOf } from "../domain/Chat.ts"

// The form for a new channel: its name (made lowercase with hyphens as it's typed, shown under the
// field), whether only invited people see it, and what it's for. The caller keeps the values and
// checks the name with `channelNameProblem`.

const styles = stylex.create({
	fields: { display: "flex", flexDirection: "column", gap: space.md },
	topic: { minBlockSize: 64 },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
})

export const NewChannelDialog = <M>(h: Html.H<M>, options: {
	readonly open: boolean
	readonly name: string
	readonly private: boolean
	readonly topic: string
	/** why the name won't do, once the reader tried */
	readonly problem: string | null
	/** the app refused it */
	readonly error: string | null
	readonly busy: boolean
	readonly onName: (value: string) => M
	readonly onPrivate: (on: boolean) => M
	readonly onTopic: (value: string) => M
	readonly onConfirm: M
	readonly onClose: M
}) => {
	const clean = channelNameOf(options.name)
	return Dialog(h, {
		key: "new-channel",
		open: options.open,
		title: "Create a channel",
		description: "Channels are where a team talks about one topic.",
		size: "sm",
		onOpenChange: () => options.onClose,
		children: [
			DialogBody(h, [h.form.attrs({ novalidate: "", ...sx(styles.fields) }).on("submit", options.onConfirm, { preventDefault: true }).children(
				FormField(h, {
					id: "new-channel-name",
					label: "Name",
					description: clean !== "" && clean !== options.name.trim() ? `It will be #${clean}` : "Lowercase, with hyphens: #launch-q4",
					...(options.problem === null ? {} : { error: options.problem }),
				}, (attrs) =>
					Input(h, { invalid: options.problem !== null }).attrs({ ...attrs, autofocus: "", autocomplete: "off", spellcheck: "false", maxlength: "100", placeholder: "launch-q4" })
						.value(options.name)
						.on("input", ({ value }) => options.onName(value))),
				Checkbox(h, { checked: options.private, label: "Private: only people you invite can see it", onToggle: options.onPrivate }),
				FormField(h, { id: "new-channel-topic", label: "What it's for", optional: true }, (attrs) =>
					Textarea(h, { style: styles.topic }).attrs({ ...attrs, rows: "2", dir: "auto" }).value(options.topic).on("input", ({ value }) => options.onTopic(value))),
				options.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(options.error),
			)]),
		],
		footer: [
			Button(h, { emphasis: "outline" }).on("click", options.onClose).children("Cancel"),
			Button(h, { tone: "primary" }).disabled(options.busy).on("click", options.onConfirm).children(options.busy ? "Creating…" : "Create"),
		],
	})
}
