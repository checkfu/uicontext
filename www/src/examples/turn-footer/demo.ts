import { Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema, Stream } from "effect"
import { Button } from "../../../../src/Button.ts"
import { TurnFooter } from "../../../../src/TurnFooter.ts"
import { sx, liveRegion } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "While it works, then after",
	description: "A running turn counts up. Stop it, or let it finish: the footer then says how long it took, when, the tokens and cost, and the files it changed. Press a file's chip, quote the answer into a reply, branch a new chat from this turn, or give it a thumb.",
}

const files = [
	{ path: "src/components/AlignmentGrid.tsx", additions: 85, deletions: 12 },
	{ path: "src/lib/easing.ts", additions: 6, deletions: 0 },
	{ path: "src/lib/spring.ts", additions: 71, deletions: 0 },
	{ path: "src/styles/shapes.css", additions: 47, deletions: 4 },
]

const Message = UiSchema.TaggedEnum({ Ticked: {}, ClickedStop: {}, ClickedRestart: {}, OpenedFile: { path: Schema.String }, Rated: { rating: Schema.Literals(["up", "down", "none"]) }, Quoted: {}, Branched: {} })

const styles = stylex.create({
	frame: { display: "grid", gap: space.md, inlineSize: "min(100%, 36rem)" },
	text: { margin: 0, fontSize: font.base, color: color.fg },
	said: { margin: 0, fontSize: font.sm, color: color.muted },
})

const answer = "Snap easing is in: a fast attack and a hard stop, with no overshoot. Reduced motion keeps the fade only."

export const TurnFooterDemo = Html.component({
	name: "TurnFooterDemo",
	model: Schema.Struct({ ms: Schema.Number, state: Schema.Literals(["running", "done", "stopped"]), said: Schema.String, rating: Schema.Literals(["up", "down", "none"]) }),
	message: Message,
}).make({
	init: () => ({ ms: 0, state: "running" as const, said: "", rating: "none" as const }),
	subscriptions: ($) => [
		$.model.state === "running" && Subscription.make("turn-clock", null, () => Stream.tick("1 second").pipe(Stream.map(() => Message.Ticked()))),
	],
	update: {
		Ticked: ($) => ($.model.ms >= 6000 ? $.evolve({ ms: 134_000, state: "done" }) : $.evolve({ ms: (n) => n + 1000 })),
		ClickedStop: ($) => $.evolve({ state: "stopped" }),
		ClickedRestart: ($) => $.evolve({ ms: 0, state: "running", said: "", rating: "none" }),
		Rated: ($, { rating }) => $.evolve({ rating }),
		OpenedFile: ($, { path }) => $.evolve({ said: `Opened ${path}.` }),
		Quoted: ($) => $.evolve({ said: "Quoted in your reply." }),
		Branched: ($) => $.evolve({ said: "Started a new chat from this turn." }),
	},
	view: (h, model) => h.div.attrs(sx(styles.frame)).children(
		model.state === "done" && h.p.attrs(sx(styles.text)).children(answer),
		TurnFooter(h, {
			key: "turn-7",
			elapsed: model.ms,
			state: model.state,
			...(model.state === "running" ? {} : { at: "2026-11-30T10:16:00.000Z" }),
			model: "Quill 4",
			tokens: model.state === "done" ? 18_600 : 4_100 + model.ms,
			cost: model.state === "done" ? 0.42 : 0.05,
			files: model.state === "done" ? files : [],
			copy: model.state === "done" ? answer : undefined,
			timeZone: "UTC",
			openedFile: (path) => Message.OpenedFile({ path }),
			...(model.rating === "none" ? {} : { rating: model.rating }),
			rated: (rating) => Message.Rated({ rating }),
			quoted: Message.Quoted(),
			branched: Message.Branched(),
		}),
		h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.said) }).children(model.said !== "" ? model.said : null),
		h.div.children(model.state === "running"
			? Button(h, { size: "sm" }).on("click", Message.ClickedStop()).children("Stop")
			: Button(h, { size: "sm" }).on("click", Message.ClickedRestart()).children("Run again")),
	),
})
