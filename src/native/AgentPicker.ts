import type * as Native from "@effect/ui-native/Native"
import type { AgentChoice } from "../domain/AgentDefault.ts"
import { only } from "../Emit.ts"
import { labels } from "../locale/labels.ts"
import { agentPickerLabels } from "../locale/en/agentPicker.ts"
import { type AgentPickerAgent, agentPicked, agentPickerEntries, agentPickerLabel, type AgentPickerModel } from "../AgentPicker.core.ts"
import { Menu } from "./Menu.ts"

export type { AgentPickerAgent, AgentPickerModel } from "../AgentPicker.core.ts"

const { t } = labels(agentPickerLabels)

// Agent Picker on a phone: the button reads "Quill 4 · High · Fast"; a sheet lists the agent,
// the model, the efforts that model takes and its fast mode. The choice is the caller's: `onChange`
// asks for the next one, already kept to what its model takes.
//
//   AgentPicker(h, { models, value: model.choice, onChange: (choice) => Msg.PickedAgent({ choice }) })

export interface AgentPickerOptions<M> {
	readonly key?: string | undefined
	readonly models: ReadonlyArray<AgentPickerModel>
	readonly agents?: ReadonlyArray<AgentPickerAgent> | undefined
	readonly value: AgentChoice
	readonly onChange: (choice: AgentChoice) => M
	/** "sm" in a composer, "md" beside a title */
	readonly size?: "sm" | "md" | undefined
	readonly disabled?: boolean | undefined
}

export const AgentPicker = <M>(h: Native.H<M>, o: AgentPickerOptions<M>) => {
	const say = (key: Parameters<typeof t>[1], vars?: Readonly<Record<string, string>>) => t(h, key, vars)
	const changed = (pick: Parameters<typeof agentPicked>[2]) => {
		const next = agentPicked(o.models, o.value, pick)
		return next === null ? undefined : o.onChange(next)
	}
	return Menu(h, {
		...(o.key === undefined ? {} : { key: o.key }),
		props: {
			label: agentPickerLabel(o.models, o.value, say, true),
			title: t(h, "agentPicker.model"),
			emphasis: "ghost",
			size: o.size ?? "sm",
			...(o.disabled === true ? { disabled: true } : {}),
			entries: agentPickerEntries({ models: o.models, agents: o.agents, value: o.value }, say),
		},
		onEmit: only({
			RequestedPickRadio: ({ group, value }) => changed({ group, value }),
			RequestedToggle: ({ value, checked }) => (value === "fast" ? changed({ fast: checked }) : undefined),
		}),
	})
}
