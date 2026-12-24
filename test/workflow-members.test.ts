import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { applyAdminChange, joinDomainProblem } from "../src/domain/WorkspaceAdmin.ts"
import { everything } from "../src/templates/automation-builder/domain/AuditLog.ts"
import { membersSeed } from "../src/templates/automation-builder/domain/Members.ts"
import { WorkflowRoute } from "../src/templates/automation-builder/routes.ts"
import { Workflows } from "../src/templates/automation-builder/services/Workflows.ts"
import { SampleLatency } from "../src/templates/shared/sample.ts"

// Members of a workflow workspace: roles, invitations, and the email domain anyone may join from.

const run = <A, E>(effect: Effect.Effect<A, E, Workflows>) =>
	Effect.runPromise(effect.pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0))))))

describe("workflow members", () => {
	it("takes a company domain to join from, and refuses a public mail domain or a non-domain", () => {
		expect(joinDomainProblem("@Northwind.example ")).toBeUndefined()
		expect(joinDomainProblem("")).toBeUndefined()
		expect(joinDomainProblem("freemail.example", ["freemail.example"])).toContain("Anyone can get")
		expect(joinDomainProblem("northwind")).toContain("isn't a domain")
		const set = applyAdminChange(membersSeed, { _tag: "JoinDomain", domain: "@Brightline.Example" }, { me: "tariq", fresh: "x" })
		expect(set._tag === "Changed" && set.admin.joinDomain).toBe("brightline.example")
		const off = applyAdminChange(membersSeed, { _tag: "JoinDomain", domain: " " }, { me: "tariq", fresh: "x" })
		expect(off._tag === "Changed" && "joinDomain" in off.admin).toBe(false)
		expect(applyAdminChange(membersSeed, { _tag: "JoinDomain", domain: "x.example" }, { me: "ana", fresh: "x" })).toMatchObject({ _tag: "Refused" })
	})

	it("invites, changes roles and logs each change; a viewer can't", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			yield* workflows.changeMembers({ _tag: "Invite", email: "Lee@Northwind.example", role: "builder" })
			yield* workflows.changeMembers({ _tag: "Role", person: "ana", role: "builder" })
			const people = yield* workflows.members
			expect(people.invitations.some((i) => i.email === "lee@northwind.example" && i.role === "builder")).toBe(true)
			expect(people.members.find((m) => m.id === "ana")?.role).toBe("builder")
			const audit = yield* workflows.auditExport(everything)
			expect(audit.slice(0, 2).map((e) => [e.action, e.target?.label, e.kind])).toEqual([["Made builder", "Ana Lindqvist", "member"], ["Invited as builder", "lee@northwind.example", "member"]])
			const refused = yield* Effect.flip(workflows.changeMembers({ _tag: "Remove", person: "tariq" }))
			expect(refused.reason).toContain("can't remove yourself")
		})))

	it("has a page", () => {
		expect(WorkflowRoute.print(WorkflowRoute.Members())).toBe("/members")
	})
})
