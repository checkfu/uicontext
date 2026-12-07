import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { sx, liveRegion } from "../../../../src/Sx.ts"
import { color, corner, font, space, family } from "../../../../src/tokens.stylex.ts"
import { callTool } from "../_shared/agent.ts"
import { SupportTicket } from "./ticket.ts"

export const example = {
	title: "Read and act like a person",
	description: "An agent reads the ticket with `page_snapshot`, then sets its status with `page_act`, through the same buttons you click.",
	order: 1,
}

const ALLOW = ["SupportTicket.PickedStatus"]

const Message = UiSchema.TaggedEnum({
	ClickedRead: {},
	ClickedAct: {},
	CompletedTool: { title: Schema.String, json: Schema.String },
})

const Read = Command.make("ReadTicketAsAgent", {}, () =>
	callTool("page_snapshot", {}, ALLOW).pipe(
		Effect.map((result) => {
			const all = (result as { readonly components?: ReadonlyArray<{ readonly id: string }> }).components ?? []
			const mine = all.find((c) => c.id === "ticket-read-act") ?? null
			return Message.CompletedTool({ title: "page_snapshot", json: JSON.stringify(mine, null, 2) })
		}),
	),
)

const Act = Command.make("SolveTicketAsAgent", {}, () =>
	callTool("page_act", { steps: [{ id: "ticket-read-act", action: "PickedStatus", input: { status: "Solved" } }] }, ALLOW).pipe(
		Effect.map((result) => Message.CompletedTool({ title: "page_act", json: JSON.stringify(result, null, 2) })),
	),
)

const styles = stylex.create({
	frame: { display: "grid", gap: space.lg, inlineSize: "min(100%, 34rem)" },
	row: { display: "flex", flexWrap: "wrap", gap: space.sm },
	output: {
		margin: 0,
		maxBlockSize: "16rem",
		overflow: "auto",
		overscrollBehavior: "contain",
		padding: space.md,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		color: color.fg,
		fontFamily: family.mono,
		fontSize: font.xs,
		whiteSpace: "pre-wrap",
		overflowWrap: "anywhere",
	},
	label: { margin: 0, fontSize: font.sm, color: color.muted },
})

export const ReadAndAct = Html.component({
	name: "ReadAndAct",
	model: Schema.Struct({ title: Schema.String, json: Schema.String }),
	message: Message,
}).make({
	init: () => ({ title: "", json: "" }),
	update: {
		ClickedRead: ($) => $.evolve({}).run(Read.make({})),
		ClickedAct: ($) => $.evolve({}).run(Act.make({})),
		CompletedTool: ($, result) => $.evolve(result),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(
			SupportTicket(h, { props: { agentId: "ticket-read-act" } }),
			h.div.attrs(sx(styles.row)).children(
				Button(h, {}).on("click", Message.ClickedRead()).children("Read it as an agent"),
				Button(h, {}).on("click", Message.ClickedAct()).children("Mark it solved as an agent"),
			),
			h.div.attrs({ role: "status", ...sx(liveRegion.quiet, styles.frame) }).children(
					model.title !== "" ? [h.p.attrs(sx(styles.label)).children(`What ${model.title} returned`),
					h.pre.attrs({ tabindex: "0", ...sx(styles.output) }).children(model.json)] : null,
				),
		),
})
