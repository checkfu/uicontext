import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { speak, speakable } from "../../../../src/chat/ReadAloud.ts"
import { Prose } from "../../../../src/Prose.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "Read a reply aloud",
	description: "The voice skips the code block and the table's markup. Press again to stop.",
	order: 1,
	uses: "button markdown",
}

const reply = "Raise the link lifetime to **30 minutes**:\n\n```ts\nexport const LINK_TTL = Duration.minutes(30)\n```\n\nThen add a test that delivers the email 20 minutes late and still signs in."

const Message = UiSchema.TaggedEnum({ ClickedRead: {}, CompletedReadReply: { spoken: Schema.Boolean } })

class ReadReply extends Command.Service<ReadReply>()("examples/ReadReply", { args: { text: Schema.String }, success: Message, mode: "switch" }) {
	static readonly layer = this.toLayer(({ text }) => Effect.map(speak(text), (result) => Message.CompletedReadReply({ spoken: result === "ended" })))
}

const styles = stylex.create({
	frame: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.lg, inlineSize: "min(100%, 34rem)" },
	said: { margin: 0, color: color.muted, fontSize: font.sm },
})

export const ReadAloudDemo = Html.component({
	name: "ReadAloudDemo",
	model: Schema.Struct({ reading: Schema.Boolean, unavailable: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ reading: false, unavailable: false }),
	update: {
		ClickedRead: ($) => ($.model.reading ? $.evolve({ reading: false }).run(Command.interrupt(ReadReply)) : $.evolve({ reading: true }).run(ReadReply.make({ text: reply }))),
		CompletedReadReply: ($, { spoken }) => $.evolve({ reading: false, unavailable: !spoken }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(
			Prose(h, reply),
			h.div.children(Button(h, { size: "sm" }).attrs({ "aria-pressed": model.reading ? "true" : "false" }).on("click", Message.ClickedRead()).children(model.reading ? "Stop reading" : "Read aloud")),
			h.p.attrs(sx(styles.said)).children(model.unavailable ? "This browser has no voice to read with." : `The voice says: “${speakable(reply)}”`),
		),
}).pipe(Component.provide(ReadReply.layer))
