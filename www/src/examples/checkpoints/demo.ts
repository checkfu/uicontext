import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { type Checkpoint, Checkpoints } from "../../../../src/Checkpoints.ts"
import { Outcome, pending } from "../../../../src/domain/Outcome.ts"
import { liveRegion, sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "Restore and fork",
	description: "Restore a turn: it asks first, and the later turns stay, so you can restore them again. Fork starts new work from a turn.",
}

const checkpoints: ReadonlyArray<Checkpoint> = [
	{ id: "c0", turn: 0, files: 0, at: "2026-12-07T09:02:00.000Z" },
	{ id: "c1", turn: 1, prompt: "Retry the export when the storage call times out", files: 2, at: "2026-12-07T09:06:00.000Z" },
	{ id: "c2", turn: 2, prompt: "Cap it at three tries and back off between them", files: 3, at: "2026-12-07T09:11:00.000Z" },
	{ id: "c3", turn: 3, prompt: "Add a test for the third failure", files: 4, at: "2026-12-07T09:15:00.000Z" },
]

const Message = UiSchema.TaggedEnum({
	RequestedRestore: { checkpoint: Schema.String },
	RequestedFork: { checkpoint: Schema.String },
	Settled: { request: Schema.String },
})

const Settle = Command.make("CheckpointsDemo/Settle", { args: { request: Schema.String } }, ({ request }) =>
	Effect.sleep(700).pipe(Effect.as(Message.Settled({ request }))))

const styles = stylex.create({
	frame: { display: "grid", gap: space.md, inlineSize: "min(100%, 30rem)" },
	said: { margin: 0, minBlockSize: "1.25rem", fontSize: font.sm, color: color.muted },
})

export const CheckpointsDemo = Html.component({
	name: "CheckpointsDemo",
	model: Schema.Struct({ current: Schema.String, outcome: Schema.NullOr(Outcome), said: Schema.String }),
	message: Message,
}).make({
	init: () => ({ current: "c3", outcome: null, said: "" }),
	update: {
		RequestedRestore: ($, { checkpoint }) => $.evolve({ outcome: pending(`restore:${checkpoint}`), said: "" }).run(Settle.make({ request: `restore:${checkpoint}` })),
		RequestedFork: ($, { checkpoint }) => $.evolve({ outcome: pending(`fork:${checkpoint}`), said: "" }).run(Settle.make({ request: `fork:${checkpoint}` })),
		Settled: ($, { request }) => {
			const [kind, id] = request.split(":")
			const turn = checkpoints.find((c) => c.id === id)?.turn ?? 0
			return kind === "restore"
				? $.evolve({ current: id ?? $.model.current, outcome: null, said: `Restored ${turn === 0 ? "the start" : `turn ${turn}`}.` })
				: $.evolve({ outcome: null, said: `Started fix/export-retry-${turn} from ${turn === 0 ? "the start" : `turn ${turn}`}.` })
		},
	},
	view: (h, model) => h.div.attrs(sx(styles.frame)).children(
		Checkpoints(h, {
			props: { id: "export-retry", checkpoints, current: model.current, can: ["restore", "fork"], outcome: model.outcome, timeZone: "UTC" },
			onEmit: { RequestedRestore: ({ checkpoint }) => Message.RequestedRestore({ checkpoint }), RequestedFork: ({ checkpoint }) => Message.RequestedFork({ checkpoint }) },
		}),
		h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.said) }).children(model.said),
	),
})
