import { describe, expect, it } from "vitest"
import { applySettingsChange, heldOf, pollSources, standingGrants } from "../src/templates/design-tool/domain/Settings.ts"
import { seedSettings } from "../src/templates/design-tool/services/seedSettings.ts"

const as = (me: string) => ({ me, fresh: "made-1", at: "2026-11-30T13:45:00.000Z" })

describe("the design team's settings", () => {
	it("connects and disconnects an app", () => {
		const on = applySettingsChange(seedSettings, { _tag: "Connection", id: "chat", connected: true }, as("alex"))
		expect(on._tag === "Changed" && on.settings.apps.find((a) => a.id === "chat")?.status).toBe("connected")
		expect(applySettingsChange(seedSettings, { _tag: "Connection", id: "repo", connected: false }, as("alex"))).toEqual({ _tag: "Refused", reason: "Code repository isn't connected." })
	})

	it("lets an AI client act for the reader until its grant ends or is revoked", () => {
		const at = as("alex").at
		expect(standingGrants(seedSettings, at).map((g) => g.id)).toEqual(["grant-coder"])
		const made = applySettingsChange(seedSettings, { _tag: "Grant", id: "g1", request: { client: "Desktop assistant", level: 2, reach: ["Habit app — v2"], lifetime: 3_600_000 } }, as("alex"))
		expect(made._tag === "Changed" && made.settings.grants[0]).toMatchObject({ id: "g1", level: 2, reach: ["Habit app — v2"], issuedAt: at, expiresAt: "2026-11-30T14:45:00.000Z" })
		const revoked = applySettingsChange(seedSettings, { _tag: "RevokeGrant", id: "grant-coder" }, as("alex"))
		expect(revoked._tag === "Changed" && standingGrants(revoked.settings, at)).toEqual([])
		expect(applySettingsChange(seedSettings, { _tag: "RevokeGrant", id: "grant-script" }, as("alex"))).toEqual({ _tag: "Refused", reason: "That grant has already ended." })
	})

	it("adds hooks and polls, and pauses, resumes, checks and removes them", () => {
		const hook = applySettingsChange(seedSettings, { _tag: "AddTrigger", id: "t1", request: { _tag: "Hook", app: "repo", events: "pull_request.*", label: "Merged PRs" } }, as("alex"))
		expect(hook._tag === "Changed" && hook.settings.triggers[0]).toMatchObject({ id: "t1", app: "Code repository", stage: "listening", address: "https://design.example.com/hooks/t1" })
		expect(pollSources(seedSettings).map((x) => x.id)).toEqual(["docs", "issues"])
		const poll = applySettingsChange(seedSettings, { _tag: "AddTrigger", id: "t2", request: { _tag: "Poll", source: "images", tool: "recent", every: 15, label: "Photos" } }, as("alex"))
		expect(poll).toEqual({ _tag: "Refused", reason: "That app isn't connected anymore." })
		const resumed = applySettingsChange(seedSettings, { _tag: "Trigger", id: "trigger-briefs", action: "resume" }, as("alex"))
		expect(resumed._tag === "Changed" && resumed.settings.triggers.find((x) => x.id === "trigger-briefs")).not.toHaveProperty("reason")
		expect(applySettingsChange(seedSettings, { _tag: "Trigger", id: "trigger-briefs", action: "check" }, as("alex"))._tag).toBe("Refused")
		const removed = applySettingsChange(seedSettings, { _tag: "Trigger", id: "trigger-ready", action: "remove" }, as("alex"))
		expect(removed._tag === "Changed" && removed.settings.triggerEvents.some((e) => e.trigger === "trigger-ready")).toBe(false)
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
