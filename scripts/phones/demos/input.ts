import { TextField } from "../../../src/native/TextField.ts"
import { screen } from "../demo.ts"

export default screen(
	(h, s) => TextField(h, { label: "Name", value: s.get("name", ""), placeholder: "Ada Lovelace", onChange: s.set("name") }),
	(h, s) => {
		const email = s.get("email", "ada@")
		return TextField(h, { label: "Email", value: email, required: true, description: "For receipts.", ...(/^[^@\s]+@[^@\s]+\.[^@\s]+$/u.test(email) ? {} : { error: "Enter an email address." }), onChange: s.set("email") })
	},
)
