import { AuditLog } from "../../../src/native/AuditLog.ts"
import { noop, scene } from "../demo.ts"

export default scene((h) => h.scroll.children(h.view.style({ paddingVertical: 12 }).children(AuditLog(h, {
	label: "Audit log",
	timeZone: "UTC",
	hasMore: true,
	onMore: noop,
	onRowAction: () => noop,
	entries: [
		{ id: "a1", at: "2026-12-08T15:02:00Z", actor: { kind: "agent", id: "scout", name: "Scout" }, onBehalfOf: { kind: "person", id: "ada", name: "Ada Park" }, via: "MCP", action: "Sent", target: { label: "the weekly report" }, place: "#finance", result: { status: "succeeded" } },
		{ id: "a2", at: "2026-12-08T11:40:00Z", actor: { kind: "agent", id: "scout", name: "Scout" }, action: "Called", target: { label: "api.example.com" }, result: { status: "refused", reason: "Outside the allowed hosts" } },
		{ id: "a3", at: "2026-12-08T09:30:00Z", actor: { kind: "person", id: "ada", name: "Ada Park" }, action: "Signed in", place: "Lisbon", result: { status: "info" }, rowAction: "End session" },
		{ id: "a4", at: "2026-12-07T18:00:00Z", actor: { kind: "person", id: "ben", name: "Ben Ito" }, action: "Changed", target: { label: "the spend limit" }, detail: "$500 → $2,000", result: { status: "waiting", label: "Held for approval" } },
	],
}))))
