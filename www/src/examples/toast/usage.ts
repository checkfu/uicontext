import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { showToast, Toaster, ToastProvider } from "../../../../src/Toast.ts"

const Message = UiSchema.TaggedEnum({ ClickedSave: {} })

// A component inside the Toaster sends a toast from its update. One that draws the Toaster in its
// own view is outside it, and can't.
const SaveButton = Html.component({ name: "SaveButton", model: Schema.Struct({}), message: Message }).make({
	init: () => ({}),
	update: {
		ClickedSave: ($) => $.send(ToastProvider, showToast({ id: "saved", title: "Changes saved", variant: "success" })),
	},
	view: (h) => Button(h).on("click", Message.ClickedSave()).children("Save"),
})

// Put one Toaster around your app's content. With createApp, in its shell:
// shell: (h, { page }) => Toaster(h, { children: [page] })
export const App = <M>(h: Html.H<M>) => Toaster(h, { children: [SaveButton(h, {})] })
