import type { Property, Value } from "../../../src/domain/Record.ts"
import { FieldValue } from "../../../src/native/Fields.ts"
import { themeOf } from "../../../src/native/Theme.ts"
import { screen } from "../demo.ts"

// one field of each kind a record screen draws, with a value
const kinds: ReadonlyArray<readonly [Property, Value | undefined]> = [
	[{ key: "status", label: "Status", kind: "select", options: [{ value: "doing", label: "In progress", tone: "blue" }] }, "doing"],
	[{ key: "priority", label: "Priority", kind: "select", options: [{ value: "high", label: "High", tone: "red" }] }, "high"],
	[{ key: "labels", label: "Labels", kind: "multiSelect", options: [{ value: "bug", label: "Bug", tone: "red" }, { value: "ios", label: "iOS" }, { value: "billing", label: "Billing", tone: "purple" }, { value: "v2", label: "v2" }] }, ["bug", "ios", "billing", "v2"]],
	[{ key: "score", label: "Score", kind: "rating" }, 4],
	[{ key: "due", label: "Due", kind: "date" }, "2026-03-14"],
	[{ key: "site", label: "Website", kind: "url" }, "https://acme.app/"],
	[{ key: "files", label: "Files", kind: "attachment" }, ["https://acme.app/files/contract.pdf", "https://acme.app/files/logo.png"]],
	[{ key: "owner", label: "Owner", kind: "person" }, undefined],
]

export default screen((h) =>
	h.view.style({ gap: 14 }).children(
		...kinds.map(([property, value]) =>
			h.view.key(property.key).style({ flexDirection: "row", alignItems: "center", gap: 12 }).children(
				h.text.style({ width: 96, color: themeOf(h).color.muted }).children(property.label),
				h.view.style({ flex: 1, minWidth: 0, alignItems: "flex-start" }).children(FieldValue(h, { property, value, locale: "en-US", labelEmpty: true })),
			)),
	))
