import { type AppAccess, PermissionList, PermissionRequest } from "../../../src/native/PermissionSheet.ts"
import { noop, screen } from "../demo.ts"

export default screen(
	(h) => PermissionRequest(h, {
		agent: "Work", state: "pending", onAllow: noop, onDeny: noop, note: "You'll be asked again next task.",
		apps: [{ id: "mail", name: "Mail", mark: { letter: "M", tone: "red" }, scope: "full", warning: "Can send email as you" }, { id: "ledger", name: "Accounting", mark: { letter: "A", tone: "orange" }, scope: "view" }],
	}),
	(h, s) => PermissionList(h, {
		apps: [
			{ id: "files", name: "Files", mark: { letter: "F", tone: "blue" }, description: "Read and edit files in your drive", access: s.get("files", "always") as AppAccess },
			{ id: "chat", name: "Team chat", mark: { letter: "T", tone: "purple" }, description: "Read channels and post messages", access: s.get("chat", "ask") as AppAccess },
			{ id: "crm", name: "CRM", mark: { letter: "R", tone: "yellow" }, description: "Read accounts and deals", access: "ask", disconnected: true },
		],
		onChange: (app, access) => s.to(app, access),
	}),
)
