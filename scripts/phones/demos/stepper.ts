import { Stepper } from "../../../src/native/Stepper.ts"
import { screen } from "../demo.ts"

const setup = [
	{ id: "account", title: "Create your account" },
	{ id: "import", title: "Import contacts", description: "3 rows have no email." },
	{ id: "invite", title: "Invite your team", optional: true },
	{ id: "done", title: "Start selling" },
]

export default screen(
	(h, s) => Stepper(h, { steps: setup, current: s.get("step", "invite"), onCurrentChange: s.set("step") }),
	(h, s) => Stepper(h, { steps: setup, current: s.get("step", "invite"), errors: ["import"], orientation: "vertical", onCurrentChange: s.set("step") }),
)
