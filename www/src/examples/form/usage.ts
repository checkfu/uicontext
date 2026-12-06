import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { FormField, Input } from "../../../../src/FormControls.ts"
import { fieldId, make } from "../../../../src/forms/Form.ts"

// The Schema is the form: its checks and their messages are the errors, its title annotations
// name the fields, and `optionalKey` fields may stay empty.
export const Profile = make(
	Schema.Struct({
		name: Schema.Trim.check(Schema.isNonEmpty({ message: "Enter your name" })).annotate({ title: "Name" }),
		email: Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+$/u, { message: "Enter an email address, like sam@example.com" })),
		team: Schema.optionalKey(Schema.String), // may stay empty; every other field is required
	}),
)

// in the Model: `form: Profile.State`; in update: Profile.change, Profile.blur, Profile.submit
export const NameField = <M>(h: Html.H<M>, form: typeof Profile.State.Type, onInput: (value: string) => M, onBlur: M) => {
	const name = Profile.validate(form).field("name")
	return FormField(h, { id: fieldId("profile", "name"), label: "Name", required: name.required, ...(name.error === undefined ? {} : { error: name.error }) }, (attrs) =>
		Input(h, { invalid: name.error !== undefined }).attrs(attrs).value(form.values.name)
			.on("input", ({ value }) => onInput(value))
			.on("blur", onBlur))
}
