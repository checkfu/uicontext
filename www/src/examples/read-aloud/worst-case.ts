import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { speak, speakable } from "../../../../src/chat/ReadAloud.ts"
import { Prose } from "../../../../src/Prose.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"
import { longUrl } from "../_shared/worst-data.ts"

// a link with a long target, a table, inline code, emoji, Arabic and Chinese mid-sentence, a long
// sum of money, and a code block the model never closed
const reply = [
	`**Done.** I checked [the export issue](${longUrl}) and the totals for Northwind 🎉:`,
	"",
	"| Region | Seats | Total |",
	"| --- | ---: | ---: |",
	"| EMEA | 10,000 | $1,284,903.57 |",
	"| الخليج | 1 | $0.99 |",
	"",
	"Run `bun run export --region=all` again, then tell 王秀英 the report is ready. شكراً!",
	"",
	"```ts",
	"export const retry = (attempts: number) =>",
].join("\n")

const Message = UiSchema.TaggedEnum({ ClickedRead: {}, CompletedReadReply: { spoken: Schema.Boolean } })

class ReadWorstReply extends Command.Service<ReadWorstReply>()("examples/ReadWorstReply", { args: { text: Schema.String }, success: Message, mode: "switch" }) {
	static readonly layer = this.toLayer(({ text }) => Effect.map(speak(text), (result) => Message.CompletedReadReply({ spoken: result === "ended" })))
}

const styles = stylex.create({
	frame: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.lg, inlineSize: "min(100%, 34rem)" },
	said: { margin: 0, color: color.muted, fontSize: font.sm, overflowWrap: "anywhere" },
})

export const ReadAloudWorstCase = Html.component({
	name: "ReadAloudWorstCase",
	model: Schema.Struct({ reading: Schema.Boolean, unavailable: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ reading: false, unavailable: false }),
	update: {
		ClickedRead: ($) => ($.model.reading ? $.evolve({ reading: false }).run(Command.interrupt(ReadWorstReply)) : $.evolve({ reading: true }).run(ReadWorstReply.make({ text: reply }))),
		CompletedReadReply: ($, { spoken }) => $.evolve({ reading: false, unavailable: !spoken }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(
			Prose(h, reply),
			h.div.children(Button(h, { size: "sm" }).attrs({ "aria-pressed": model.reading ? "true" : "false" }).on("click", Message.ClickedRead()).children(model.reading ? "Stop reading" : "Read aloud")),
			h.p.attrs(sx(styles.said)).children(model.unavailable ? "This browser has no voice to read with." : `The voice says: “${speakable(reply)}”`),
		),
}).pipe(Component.provide(ReadWorstReply.layer))

export const example = { title: "Worst case", uses: "button markdown" }
