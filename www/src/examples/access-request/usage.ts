import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { AccessRequest } from "../../../../src/AccessRequest.ts"

const Message = UiSchema.TaggedEnum({ AskedForAccess: { role: Schema.String, note: Schema.String } })

const roles = [{ value: "view", label: "Can view" }, { value: "edit", label: "Can edit" }]

export const LockedPage = (h: Html.H<typeof Message.Type>, status: "none" | "asked" | "declined", asked?: string) =>
	AccessRequest(h, {
		props: { roles, defaultRole: "edit", status, ...(asked === undefined ? {} : { asked }) },
		// send the request, then pass where it stands back as `status`
		onEmit: { RequestedAccess: ({ role, note }) => Message.AskedForAccess({ role, note }) },
	})
