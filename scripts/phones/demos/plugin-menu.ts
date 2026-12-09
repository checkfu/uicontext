import { CommandCards, PluginMenu } from "../../../src/native/PluginMenu.ts"
import { noop, screen } from "../demo.ts"

export default screen(
	(h, s) => PluginMenu(h, {
		plugins: [{ id: "sales", name: "Sales", commands: [{ name: "account-plan", description: "Update an account deck from the data room" }, { name: "call-prep", description: "Talking points and risks for a customer meeting" }] }],
		connectors: [
			{ id: "files", name: "Files", included: s.get("files", true) },
			{ id: "mail", name: "Mail", included: s.get("mail", false) },
			{ id: "crm", name: "CRM", included: false, disconnected: true },
		],
		onCommand: () => noop,
		onConnector: (id, included) => s.to(id, included),
	}),
	(h) => CommandCards(h, {
		commands: [
			{ plugin: "sales", pluginName: "Sales", name: "account-plan", description: "Update an account deck from the data room" },
			{ plugin: "finance", pluginName: "Finance", name: "reconcile", description: "Match last month's invoices to payments" },
		],
		onSelect: () => noop,
	}),
)
