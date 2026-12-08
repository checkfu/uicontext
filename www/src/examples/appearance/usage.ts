import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { Appearance, PersonalAppearance, WorkspaceAppearance } from "../../../../src/Appearance.ts"

const Message = UiSchema.TaggedEnum({
	RequestedWorkspace: { appearance: WorkspaceAppearance },
	RequestedPersonal: { personal: PersonalAppearance },
})

export const AppearanceSettings = (h: Html.H<typeof Message.Type>, workspace: WorkspaceAppearance, personal: PersonalAppearance, admin: boolean) =>
	Appearance(h, {
		props: { workspace, personal, ...(admin ? {} : { readOnly: "Only owners and admins can change this." }) },
		onEmit: {
			RequestedWorkspace: ({ appearance }) => Message.RequestedWorkspace({ appearance }),
			RequestedPersonal: ({ personal }) => Message.RequestedPersonal({ personal }),
		},
	})
