import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { changeReleases, ReleasePipeline, Releases, ShipsIn } from "../../../../src/ReleasePipeline.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

// a budgeting app's store releases: what's in review, rolling out and live on each store
const today = "2026-12-09"
const stages = [
	{ id: "planned", name: "Planned", kind: "planned" },
	{ id: "review", name: "In review", kind: "started" },
	{ id: "rollout", name: "Rolling out", kind: "started" },
	{ id: "live", name: "Live", kind: "completed" },
	{ id: "pulled", name: "Pulled", kind: "canceled" },
] as const
const none = { state: "none", body: "" } as const
const start: Releases = {
	pipelines: [{ id: "ios", name: "App Store", stages: [...stages] }, { id: "android", name: "Play Store", stages: [...stages] }],
	releases: [
		{ id: "i41", name: "Pocket 4.1", version: "4.1.0", pipeline: "ios", stage: "review", startDate: "2026-12-01", targetDate: "2026-12-11", closedDay: "", issues: ["BUD-88", "BUD-91", "BUD-93"], notes: none },
		{ id: "i42", name: "Pocket 4.2", version: "4.2.0", pipeline: "ios", stage: "planned", startDate: "2026-12-14", targetDate: "2027-01-08", closedDay: "", issues: ["BUD-97"], notes: none },
		{ id: "i40", name: "Pocket 4.0", version: "4.0.2", pipeline: "ios", stage: "live", startDate: "2026-11-10", targetDate: "2026-11-24", closedDay: "2026-11-26", issues: ["BUD-70", "BUD-74"], notes: none },
		{ id: "a41", name: "Pocket 4.1", version: "4.1.0", pipeline: "android", stage: "rollout", startDate: "2026-12-01", targetDate: "2026-12-05", closedDay: "", issues: ["BUD-89"], notes: none },
	],
}

const styles = stylex.create({ stack: { display: "grid", gap: space.lg } })

const Message = UiSchema.TaggedEnum({ Advanced: { id: Schema.String } })

export const ReleasePipelineDemo = Html.component({
	name: "ReleasePipelineDemo",
	model: Schema.Struct({ data: Releases }),
	message: Message,
}).make({
	init: () => ({ data: start }),
	update: {
		// to the next stage of its pipeline, by the kit's rules
		Advanced: ($, { id }) => {
			const { data } = $.model
			const release = data.releases.find((r) => r.id === id)
			const order = data.pipelines.find((p) => p.id === release?.pipeline)?.stages ?? []
			const next = order[order.findIndex((s) => s.id === release?.stage) + 1]
			if (release === undefined || next === undefined || next.kind === "canceled") return $.model
			const moved = changeReleases(data, { _tag: "Move", release: id, stage: next.id }, today)
			return typeof moved === "string" ? $.model : $.evolve({ data: moved })
		},
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.stack)).children(
			ReleasePipeline(h, { data: model.data, pipeline: "ios", today, onOpen: (id) => Message.Advanced({ id }) }),
			ReleasePipeline(h, { data: model.data, pipeline: "android", today, onOpen: (id) => Message.Advanced({ id }) }),
			ShipsIn(h, { data: model.data, item: "BUD-88", today }),
		),
})

export const example = { title: "Store releases", description: "Press a release to move it on: `changeReleases` takes it to its pipeline's next stage, and the counts and the chip follow." }
