import { Schema } from "effect"

// A model an agent or bot can run on, as a picker offers it, with no host: its name and, where known, what it
// costs and how fast it answers, so a person picks by trade-off rather than by name. "" when it isn't known.

export const ModelCost = /* @__PURE__ */ Schema.Literals(["", "low", "medium", "high"])
export const ModelSpeed = /* @__PURE__ */ Schema.Literals(["", "fast", "balanced", "slow"])

export const ModelOffer = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	cost: ModelCost,
	speed: ModelSpeed,
})
export type ModelOffer = typeof ModelOffer.Type

const costWords = { "": "", low: "Low cost", medium: "Medium cost", high: "High cost" } as const
const speedWords = { "": "", fast: "Fast", balanced: "Balanced", slow: "Slow" } as const

/** What a model trades, in a few words: "Low cost · Fast"; "" when nothing is known. */
export const modelHint = (m: Pick<ModelOffer, "cost" | "speed">) => [costWords[m.cost], speedWords[m.speed]].filter((w) => w !== "").join(" · ")

/** A model's name by id, or the id itself for one the list no longer offers. */
export const modelNameOf = (models: ReadonlyArray<ModelOffer>, id: string) => models.find((m) => m.id === id)?.name ?? id
