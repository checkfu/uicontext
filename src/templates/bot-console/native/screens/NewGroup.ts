import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { CheckboxGroup } from "../../../../native/CheckboxGroup.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { groupNameOf, startingMembers } from "../../domain/Bot.ts"
import { WatchBots } from "../../queries/WatchBots.ts"
import { MakeGroup } from "../commands.ts"

// A new group, in a sheet: pick its bots (the primary one is in from the start) and, if you like, name it.
// Left unnamed, it takes its bots' names. Start makes it, and the app opens it.

const NewGroupMessage = UiSchema.TaggedEnum({
	ChangedName: { name: Schema.String },
	ChangedMembers: { members: Schema.Array(Schema.String) },
	PressedStart: {},
	Made: { group: Schema.String },
	Failed: { reason: Schema.String },
	RequestedClose: {},
})

export const NewGroupEvents = UiSchema.TaggedEnum({
	Created: { group: Schema.String },
	Closed: {},
})

const styles = themed((t) => ({
	error: { ...t.type.meta, color: t.color.danger },
} as const))

export const NewGroup = Native.component({
	name: "NewGroup",
	props: Schema.Struct({}),
	model: Schema.Struct({ name: Schema.String, members: Schema.NullOr(Schema.Array(Schema.String)), making: Schema.Boolean, error: Schema.NullOr(Schema.String) }),
	message: NewGroupMessage,
	events: NewGroupEvents,
	reads: { theme: themeSource },
	queries: { bots: { query: WatchBots, args: () => ({}) } },
}).make({
	// members stay null until the person picks: the primary bot is in by default
	init: () => ({ name: "", members: null, making: false, error: null }),
	update: {
		ChangedName: ($, { name }) => $.evolve({ name, error: null }),
		ChangedMembers: ($, { members }) => $.evolve({ members, error: null }),
		PressedStart: ($) => {
			if ($.model.making) return $.model
			const bots = AsyncResult.getOrElse($.queries.bots, () => [])
			const members = $.model.members ?? startingMembers(bots)
			return $.evolve({ making: true, error: null }).run(MakeGroup.make({ name: groupNameOf($.model.name, members, bots), members: [...members] }).pipe(Command.match({
				onSuccess: (group) => NewGroupMessage.Made({ group }),
				onFailure: (e) => NewGroupMessage.Failed({ reason: e.reason }),
			})))
		},
		Made: ($, { group }) => $.evolve({ making: false }).emit(NewGroupEvents.Created({ group })),
		Failed: ($, { reason }) => $.evolve({ making: false, error: reason }),
		RequestedClose: ($) => $.emit(NewGroupEvents.Closed()),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const bots = AsyncResult.getOrElse(h.queries.bots, () => [])
		const members = model.members ?? startingMembers(bots)
		return h.view.children(Sheet(h, {
			open: true,
			title: "New group",
			description: "Several bots and you in one conversation.",
			onOpenChange: (open) => (open ? undefined : NewGroupMessage.RequestedClose()),
			children: [
				CheckboxGroup(h, {
					key: "members",
					legend: "Bots",
					description: "Pick at least two.",
					options: bots.map((b) => ({ value: b.id, label: b.name, description: b.primary ? `${b.role} · Primary` : b.role })),
					value: members,
					disabled: model.making,
					testID: "group-members",
					onChange: (picked) => NewGroupMessage.ChangedMembers({ members: picked }),
				}),
				TextField(h, {
					key: "name",
					label: "Name",
					optional: true,
					placeholder: members.length > 0 ? groupNameOf("", members, bots) : "Spring launch",
					value: model.name,
					returnKey: "done",
					testID: "group-name",
					onChange: (name) => NewGroupMessage.ChangedName({ name }),
				}),
				model.error !== null && h.text.style(s.error).prop("role", "alert").children(model.error),
			],
			footer: [
				Button(h, { label: "Start group", tone: "primary", busy: model.making, busyLabel: "Starting…", disabled: members.length < 2, onPress: NewGroupMessage.PressedStart(), testID: "start-group" }),
			],
		}))
	},
})
