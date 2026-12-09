import { Redacted } from "effect"
import { HtmlCommand } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { ssr } from "./kit-harness.ts"
import { ApiKeys } from "../src/blocks/saas/ApiKeys.ts"
import { ApiKeysEvents, ApiKeysMessage, type ApiKeysProps, apiKeysCopy } from "../src/blocks/saas/ApiKeys.core.ts"

const keys = [{ id: "k1", name: "Nightly export", prefix: "tw_3f9a", access: "write" as const, created: "Created Mar 3", lastUsed: "Never used" }]
const props = (extra: Partial<ApiKeysProps> = {}): ApiKeysProps => ({ keys, ...extra })

describe("API keys", () => {
	it("asks for a name before it creates, and sends the access and expiry picked", () => {
		const s = Story.start(ApiKeys, props())
		// the name field takes focus when the form opens, and again when it's missing
		s.send(ApiKeysMessage.ClickedCreate()).resolve(HtmlCommand.Focus, { found: true }).send(ApiKeysMessage.SubmittedCreate()).resolve(HtmlCommand.Focus, { found: true })
		expect(s.current.emitted).toEqual([])
		s.send(ApiKeysMessage.UpdatedName({ name: " Billing sync " })).send(ApiKeysMessage.PickedAccess({ access: "admin" })).send(ApiKeysMessage.PickedExpiry({ expires: "365" })).send(ApiKeysMessage.SubmittedCreate())
		s.emitted(ApiKeysEvents.RequestedCreate({ name: "Billing sync", access: "admin", expires: "365" }))
	})

	it("asks only for a name when the app leaves access and expiry out, and names its tokens its way", async () => {
		const s = Story.start(ApiKeys, props({ asks: [], copy: { title: "Connections", noun: "token" } }))
		s.send(ApiKeysMessage.ClickedCreate()).resolve(HtmlCommand.Focus, { found: true }).send(ApiKeysMessage.UpdatedName({ name: "Editor" })).send(ApiKeysMessage.SubmittedCreate())
		s.emitted(ApiKeysEvents.RequestedCreate({ name: "Editor", access: "read", expires: "never" }))
		expect(apiKeysCopy({ noun: "token" })).toMatchObject({ create: "Create token", secret: "Token", createTitle: "Create a token" })
		const html = await ssr(ApiKeys, props({ asks: [], usage: "URL: https://example.test/mcp", copy: { title: "Connections", noun: "token" } }))
		expect(html).toContain("Connections")
		expect(html).toContain("URL: https://example.test/mcp")
		// without access, the list doesn't show any
		expect(html).not.toContain("Read and write")
	})

	it("revokes a key only after the confirm, and forgets a shown key once it's closed", () => {
		const s = Story.start(ApiKeys, props({ created: { name: "Editor", value: Redacted.make("bt_secret") } }))
		s.send(ApiKeysMessage.ClickedRevoke({ id: "gone" }))
		expect(s.current.model.revoking).toBeNull()
		s.send(ApiKeysMessage.ClickedRevoke({ id: "k1" })).send(ApiKeysMessage.ClosedRevoke())
		expect(s.current.emitted).toEqual([])
		s.send(ApiKeysMessage.ClickedRevoke({ id: "k1" })).send(ApiKeysMessage.ConfirmedRevoke())
		s.emitted(ApiKeysEvents.RequestedRevoke({ id: "k1" }))
		s.send(ApiKeysMessage.ClickedDoneShownOnce())
		s.emitted(ApiKeysEvents.RequestedForgetCreated())
	})
})
