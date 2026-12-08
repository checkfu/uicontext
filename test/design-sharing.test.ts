import { describe, expect, it } from "vitest"
import { changeSharing, type FileSharing, shareCandidates } from "../src/templates/design-tool/domain/Design.ts"

describe("sharing a design file", () => {
	const team = [{ id: "sam", name: "Sam Rivera", kind: "person" as const }]
	const sharing: FileSharing = {
		general: "restricted",
		entries: [
			{ id: "me", name: "Me", kind: "person", role: "owner", lockedReason: "Owner", you: true },
			{ id: "priya", name: "Priya", kind: "person", role: "edit" },
		],
	}

	it("adds from the team or by email, changes a role, removes someone, and opens the link", () => {
		const added = changeSharing(sharing, team, { _tag: "RequestedAdd", id: "sam", role: "view" })
		expect(added.entries.at(-1)).toEqual({ id: "sam", name: "Sam Rivera", kind: "person", role: "view" })
		expect(shareCandidates(added, team)).toEqual([])
		expect(changeSharing(sharing, team, { _tag: "RequestedInvite", emails: ["a@b.co"], role: "edit" }).entries.at(-1)).toMatchObject({ id: "a@b.co", role: "edit" })
		expect(changeSharing(sharing, team, { _tag: "RequestedRole", id: "priya", role: "view" }).entries[1]!.role).toBe("view")
		expect(changeSharing(sharing, team, { _tag: "RequestedRemove", id: "priya" }).entries).toHaveLength(1)
		expect(changeSharing(sharing, team, { _tag: "RequestedGeneral", value: "link" }).general).toBe("link")
	})

	it("keeps the owner's row as it is", () => {
		expect(changeSharing(sharing, team, { _tag: "RequestedRemove", id: "me" })).toEqual(sharing)
		expect(changeSharing(sharing, team, { _tag: "RequestedRole", id: "me", role: "view" }).entries[0]!.role).toBe("owner")
	})
})
