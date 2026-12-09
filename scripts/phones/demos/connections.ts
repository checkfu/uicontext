import { ConnectorCatalog } from "../../../src/native/Connect.ts"
import { padded } from "../demo.ts"

export default padded((h) => ConnectorCatalog(h, {
	props: { label: "Apps", layout: "row", connectors: [
		{ id: "crm", name: "Pipeline CRM", category: "Sales", status: "connected", account: "sales@northwind.example", usedBy: "Used in 4 workflows", can: ["connect", "disconnect"], disconnectWarning: "4 workflows stop at the step that uses it." },
		{ id: "billing", name: "Billing", category: "Finance", status: "expired", account: "Northwind billing", detail: "Sign in again: the password changed." },
		{ id: "sheets", name: "Sheets", category: "Productivity", status: "available", description: "Add rows and find them." },
	] },
}))
