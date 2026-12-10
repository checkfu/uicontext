import type * as Native from "@effect/ui-native/Native"
import { RadioGroup } from "../../../native/RadioGroup.ts"
import { SegmentedControl } from "../../../native/SegmentedControl.ts"
import { Switch } from "../../../native/Switch.ts"
import { type AgentChoice, effortName, effortsOf, hasFast } from "../../../domain/AgentDefault.ts"
import { harnesses, type ModelInfo } from "../domain/Workspace.ts"

// The agent, model, effort and fast mode a workspace starts with, as a phone's sheet asks for them:
// effort lists only what the model takes (a short list on one row, a long one as a list) and fast
// mode shows only for a model that has one. New workspace and Settings both use it.

export const AgentFields = <M>(h: Native.H<M>, o: {
	readonly choice: AgentChoice
	readonly list: ReadonlyArray<ModelInfo>
	readonly picked: (field: "harness" | "model" | "effort", value: string) => M
	readonly toggledFast: (on: boolean) => M
	/** shows the price per million tokens under each model */
	readonly prices?: boolean
	/** the fields to ask for; all four when left out */
	readonly only?: ReadonlyArray<"harness" | "model" | "effort" | "fast">
}) => {
	const asks = (field: "harness" | "model" | "effort" | "fast") => o.only === undefined || o.only.includes(field)
	const efforts = effortsOf(o.list, o.choice.model)
	const effortOptions = efforts.map((e) => ({ value: e, label: effortName[e] }))
	const effort = (value: string) => o.picked("effort", value)
	return [
		asks("harness") && harnesses.length > 1 && RadioGroup(h, {
			key: "harness", label: "Agent", value: o.choice.harness,
			options: harnesses.map((x) => ({ value: x.id, label: x.name, ...(x.hint === undefined ? {} : { description: x.hint }) })),
			onChange: (value) => o.picked("harness", value),
		}),
		asks("model") && o.list.length > 1 && RadioGroup(h, {
			key: "model", label: "Model", value: o.choice.model,
			options: o.list.map((m) => ({
				value: m.id, label: m.name,
				...(o.prices === true ? { description: `$${m.price.input} in · $${m.price.output} out per million tokens${m.fast === true ? " · Fast mode" : ""}` } : m.fast === true ? { description: "Has a fast mode" } : {}),
			})),
			onChange: (value) => o.picked("model", value),
		}),
		asks("effort") && efforts.length > 1 && (efforts.length <= 4
			? SegmentedControl(h, { key: `effort-${o.choice.model}`, label: "Effort", value: o.choice.effort, options: effortOptions, onChange: effort })
			: RadioGroup(h, { key: `effort-${o.choice.model}`, label: "Effort", value: o.choice.effort, options: effortOptions, onChange: effort })),
		asks("fast") && hasFast(o.list, o.choice.model) && Switch(h, { key: "fast", label: "Fast mode", description: "Quicker answers, at a higher price.", checked: o.choice.fast, onToggle: o.toggledFast, testID: "agent-fast" }),
	]
}
