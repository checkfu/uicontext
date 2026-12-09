import { describe, expect, it } from "vitest"
import { applySettingsChange, heldOf } from "../src/templates/design-tool/domain/Settings.ts"
import { seedSettings } from "../src/templates/design-tool/services/seedSettings.ts"

const as = (me: string) => ({ me, fresh: "made-1", at: "2026-11-30T13:45:00.000Z" })

describe("the design team's settings", () => {
	it("connects and disconnects an app or an AI client", () => {
		const on = applySettingsChange(seedSettings, { _tag: "Connection", id: "chat", connected: true }, as("alex"))
		expect(on._tag === "Changed" && on.settings.apps.find((a) => a.id === "chat")?.status).toBe("connected")
		const off = applySettingsChange(seedSettings, { _tag: "Connection", id: "client-coder", connected: false }, as("alex"))
		expect(off._tag === "Changed" && off.settings.clients.find((a) => a.id === "client-coder")).toMatchObject({ status: "disconnected" })
		expect(applySettingsChange(seedSettings, { _tag: "Connection", id: "repo", connected: false }, as("alex"))).toEqual({ _tag: "Refused", reason: "Code repository isn't connected." })
	})

	it("lets owners and admins set the month's limit, in whole tokens", () => {
		const set = applySettingsChange(seedSettings, { _tag: "Limit", limit: 2_000_000 }, as("priya"))
		expect(set._tag === "Changed" && set.settings.spend.limit).toBe(2_000_000)
		expect(applySettingsChange(seedSettings, { _tag: "Limit", limit: null }, as("tom"))._tag).toBe("Refused")
		expect(applySettingsChange(seedSettings, { _tag: "Limit", limit: 1.5 }, as("alex"))._tag).toBe("Refused")
		expect(heldOf(seedSettings.spend)).toBe(60_000)
	})

	it("keeps the workspace's rules for people", () => {
		expect(applySettingsChange(seedSettings, { _tag: "Admin", change: { _tag: "Remove", person: "alex" } }, as("alex"))._tag).toBe("Refused")
		const invited = applySettingsChange(seedSettings, { _tag: "Admin", change: { _tag: "Invite", email: "kim@studio.example", role: "member" } }, as("alex"))
		expect(invited._tag === "Changed" && invited.settings.invitations.at(-1)).toMatchObject({ id: "made-1", email: "kim@studio.example" })
	})
})
