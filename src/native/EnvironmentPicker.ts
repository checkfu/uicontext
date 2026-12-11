import type * as Native from "@effect/ui-native/Native"
import type { Device, Environment } from "../domain/Environment.ts"
import { Menu } from "./Menu.ts"
import { only } from "../Emit.ts"
import { labels } from "../locale/labels.ts"
import { environmentPickerLabels } from "../locale/en/environmentPicker.ts"
import { environmentEntries, environmentLabel, environmentPicked, NEW_ENVIRONMENT } from "../EnvironmentPicker.core.ts"

const { t } = labels(environmentPickerLabels)

// Environment Picker on a phone: the button names the environment; a sheet lists each with its
// repository and where it runs, marks the ones that can't start now, and can offer "No environment"
// and "New environment…". The choice is the caller's, as on the web.
//
//   EnvironmentPicker(h, { environments, value: model.env, onChange: (id) => Msg.PickedEnv({ id }) })

export interface EnvironmentPickerOptions<M> {
	readonly key?: string | undefined
	readonly environments: ReadonlyArray<Environment>
	/** the devices environments run on, for their names and whether they're online */
	readonly devices?: ReadonlyArray<Device> | undefined
	/** the environment's id, or null for none */
	readonly value: string | null
	readonly onChange: (id: string | null) => M
	/** offers "No environment": the session only talks */
	readonly allowNone?: boolean | undefined
	/** offers "New environment…" */
	readonly onCreate?: M | undefined
	/** "sm" in a composer, "md" beside a title */
	readonly size?: "sm" | "md" | undefined
	readonly disabled?: boolean | undefined
}

export const EnvironmentPicker = <M>(h: Native.H<M>, o: EnvironmentPickerOptions<M>) => {
	const say = (key: Parameters<typeof t>[1], vars?: Readonly<Record<string, string>>) => t(h, key, vars)
	return Menu(h, {
		...(o.key === undefined ? {} : { key: o.key }),
		props: {
			label: environmentLabel(o.environments, o.value, say),
			title: t(h, "environmentPicker.environment"),
			emphasis: "ghost",
			size: o.size ?? "sm",
			...(o.disabled === true ? { disabled: true } : {}),
			entries: environmentEntries({ environments: o.environments, devices: o.devices, value: o.value, allowNone: o.allowNone, canCreate: o.onCreate !== undefined }, say),
		},
		onEmit: only({
			RequestedPickRadio: ({ value }) => {
				const id = environmentPicked(o, value)
				return id === undefined || id === o.value ? undefined : o.onChange(id)
			},
			RequestedPick: ({ value }) => (value === NEW_ENVIRONMENT ? o.onCreate : undefined),
		}),
	})
}
