import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { pageKeys } from "../../../../src/PageKeys.ts"

const Message = UiSchema.TaggedEnum({ PressedCompose: {}, PressedGoTo: { place: Schema.String } })

// in a component: `subscriptions: () => [mailKeys]`. For keys that work on every page, give the
// component a place in createApp's shell. A key typed into a field, a dialog or a menu stays theirs.
export const mailKeys = pageKeys("Mail", [
	{ key: "c", message: Message.PressedCompose() },
	{ keys: ["g", "i"], message: Message.PressedGoTo({ place: "inbox" }) },
	{ keys: ["g", "s"], message: Message.PressedGoTo({ place: "sent" }) },
])
