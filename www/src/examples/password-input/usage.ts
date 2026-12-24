import type { Html } from "effect/ui/html"
import { FormField } from "../../../../src/FormControls.ts"
import { PasswordInput } from "../../../../src/PasswordInput.ts"

// keep `password` and `shown` in your Model, and set `shown` back to false as the form is sent
export const Password = <M>(h: Html.H<M>, model: { password: string; shown: boolean }, onInput: (value: string) => M, onToggleShown: M) =>
	FormField(h, { id: "password", label: "Password" }, (field) =>
		PasswordInput(h, { field, value: model.password, shown: model.shown, autocomplete: "current-password", onInput, onToggleShown }))
