import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { SettingCard } from "../../../../src/SettingCard.ts"

const Message = UiSchema.TaggedEnum({ ChangedSetting: { value: Schema.Union([Schema.Boolean, Schema.String]) }, OpenedSettings: {} })

// the value is yours: show it, save what the card asks for, pass back how saving went
export const Card = (h: Html.H<typeof Message.Type>, on: boolean) =>
	SettingCard(h, {
		key: "cleanup",
		title: "Delete branches after merge",
		control: { _tag: "Switch", on },
		onChange: (value) => Message.ChangedSetting({ value }),
		openSettings: Message.OpenedSettings(),
	})
