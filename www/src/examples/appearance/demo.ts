import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Appearance, appearanceAttrs, defaultPersonal, PersonalAppearance, resolveAppearance, WorkspaceAppearance } from "../../../../src/Appearance.ts"
import { Outcome, pending } from "../../../../src/domain/Outcome.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, space } from "../../../../src/tokens.stylex.ts"

// An admin's view: the workspace's look waits on a pretend server for a moment, then the whole
// card wears it. The device's own picks apply at once.

const Message = UiSchema.TaggedEnum({
	RequestedWorkspace: { appearance: WorkspaceAppearance },
	SavedWorkspace: { appearance: WorkspaceAppearance },
	RequestedPersonal: { personal: PersonalAppearance },
})

const Save = Command.make("AppearanceDemo.save", { args: { appearance: WorkspaceAppearance } }, ({ appearance }) =>
	Effect.sleep("400 millis").pipe(Effect.as(Message.SavedWorkspace({ appearance }))),
)

const styles = stylex.create({
	card: {
		inlineSize: "min(100%, 40rem)",
		padding: space.xl,
		color: color.fg,
		backgroundColor: color.app,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
	},
})

export const AppearanceDemo = Html.component({
	name: "AppearanceDemo",
	model: Schema.Struct({ workspace: WorkspaceAppearance, personal: PersonalAppearance, outcome: Schema.NullOr(Outcome) }),
	message: Message,
}).make({
	init: () => ({ workspace: { theme: "paper", scheme: "system", density: "comfortable" }, personal: defaultPersonal, outcome: null }),
	update: {
		RequestedWorkspace: ($, { appearance }) => $.evolve({ outcome: pending("workspace") }).run(Save.make({ appearance })),
		SavedWorkspace: ($, { appearance }) => $.evolve({ workspace: appearance, outcome: null }),
		RequestedPersonal: ($, { personal }) => $.evolve({ personal }),
	},
	view: (h, model) =>
		h.div.attrs(appearanceAttrs(resolveAppearance(model.workspace, model.personal), styles.card)).children(
			Appearance(h, {
				props: { workspace: model.workspace, personal: model.personal, outcome: model.outcome },
				onEmit: {
					RequestedWorkspace: ({ appearance }) => Message.RequestedWorkspace({ appearance }),
					RequestedPersonal: ({ personal }) => Message.RequestedPersonal({ personal }),
				},
			}),
		),
})

export const example = { title: "Appearance" }
