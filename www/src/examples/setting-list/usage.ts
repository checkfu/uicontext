import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { type SettingItem, SettingList } from "../../../../src/SettingList.ts"

const Message = UiSchema.TaggedEnum({
	SwitchedSetting: { id: Schema.String, on: Schema.Boolean },
	PickedSetting: { id: Schema.String, value: Schema.String },
})

export const Notifications = (h: Html.H<typeof Message.Type>, items: ReadonlyArray<SettingItem>) =>
	SettingList(h, {
		props: { label: "Notifications", items },
		onEmit: {
			RequestedSwitch: ({ id, on }) => Message.SwitchedSetting({ id, on }),
			RequestedOpen: () => undefined, RequestedChoice: ({ id, value }) => Message.PickedSetting({ id, value }),
		},
	})
