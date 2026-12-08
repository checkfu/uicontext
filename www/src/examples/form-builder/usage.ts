import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { FormConfig, type Property } from "../../../../src/domain/Record.ts"
import { FormBuilder } from "../../../../src/FormBuilder.ts"

const Message = UiSchema.TaggedEnum({ SavedForm: { form: FormConfig } })

export const RequestFormSettings = (h: Html.H<typeof Message.Type>, fields: ReadonlyArray<Property>, form: FormConfig) =>
	FormBuilder(h, {
		props: { label: "Request form", fields, form },
		// save the whole form on the view, then pass it back as `form`
		onEmit: { RequestedForm: ({ form }) => Message.SavedForm({ form }) },
	})
