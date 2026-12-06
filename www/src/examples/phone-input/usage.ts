import type { Html } from "effect/ui/html"
import { FormField } from "../../../../src/FormControls.ts"
import { PhoneInput } from "../../../../src/PhoneInput.ts"

export const Phone = <M>(h: Html.H<M>, phone: string, onChange: (value: string, valid: boolean) => M) =>
	FormField(h, { id: "phone", label: "Phone" }, (field) =>
		PhoneInput(h, { props: { field, value: phone, country: "US" }, onEmit: { RequestedChange: ({ value, valid }) => onChange(value, valid) } }))
