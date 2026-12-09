import { AccountMenu } from "../../../src/native/AccountMenu.ts"
import { padded } from "../demo.ts"

export default padded((h) => AccountMenu(h, {
	props: {
		person: { id: "ada", name: "Ada Park", kind: "person", email: "ada@northstar.dev" },
		workspace: { id: "northstar", name: "Northstar" },
		workspaces: [{ id: "northstar", name: "Northstar", detail: "Team plan · 14 members" }, { id: "labs", name: "Northstar Labs" }],
		items: [{ id: "settings", label: "Settings" }, { id: "help", label: "Help" }],
	},
}))
