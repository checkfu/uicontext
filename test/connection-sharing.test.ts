import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { mayShare, ownerLine, shareRefusal } from "../src/domain/ConnectionSharing.ts"
import { everything } from "../src/templates/automation-builder/domain/AuditLog.ts"
import { accountCard, byOwner, sharingNote, viewerOf } from "../src/templates/automation-builder/connectionCards.ts"
import { AutomationBuilderNative } from "../src/templates/automation-builder/native/App.ts"
import { WorkflowRoute } from "../src/templates/automation-builder/routes.ts"
import { Workflows } from "../src/templates/automation-builder/services/Workflows.ts"
import { SampleLatency } from "../src/templates/shared/sample.ts"
import { role } from "./hosts/native.ts"

// Connections are their members' own: each member sees theirs and the shared ones, only an owner
// shares one, and the workspace says who may. Taking a share back is never refused.

const run = <A, E>(effect: Effect.Effect<A, E, Workflows>) =>
	Effect.runPromise(effect.pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0))))))

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: WorkflowRoute }), Layer.succeed(SampleLatency, 0))
const phone = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | Layer.Success<typeof layers>>) => effect.pipe(Effect.scoped, Effect.provide(layers), Effect.runPromise)
const press = { x: 0, y: 0 }

describe("connection sharing", () => {
	it("lets builders share under the start policy, admins under admins-only, and nobody under nobody", () => {
		expect(mayShare("builders", "builder")).toBe(true)
		expect(mayShare("builders", "viewer")).toBe(false)
		expect(mayShare("admins", "builder")).toBe(false)
		expect(mayShare("admins", "admin")).toBe(true)
		expect(mayShare("nobody", "owner")).toBe(false)
		const mine = { owner: "me", shared: true }
		expect(shareRefusal({ connection: mine, shared: false, me: "me", role: "builder", policy: "nobody", ownerName: "" })).toBeUndefined()
		expect(shareRefusal({ connection: mine, shared: true, me: "you", role: "admin", policy: "builders", ownerName: "Ana" })).toBe("Only Ana can share it.")
		expect(ownerLine(mine, "me", "")).toBe("Yours, shared with the workspace")
		expect(ownerLine(mine, "you", "Ana")).toBe("Shared by Ana")
	})

	it("lists yours and the shared ones, and shares only your own while the policy lets you", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const seen = (yield* workflows.connections).map((c) => c.id)
			expect(seen).toContain("crm-sales")
			expect(seen).toContain("tasks-ops")
			expect(seen).not.toContain("calendar-dev")
			expect(yield* Effect.flip(workflows.shareConnection("crm-sales", false))).toMatchObject({ reason: "Only Jonah Okafor can share it." })
			expect((yield* workflows.shareConnection("tasks-ops", true)).shared).toBe(true)
			yield* workflows.setSharing("nobody")
			expect(yield* Effect.flip(workflows.shareConnection("calendar-tariq", true))).toMatchObject({ reason: "Sharing connections is turned off for this workspace." })
			expect((yield* workflows.shareConnection("tasks-ops", false)).shared).toBe(false)
			const actions = (yield* workflows.auditExport(everything)).map((e) => e.action)
			expect(actions).toEqual(expect.arrayContaining(["Shared a connection with the workspace", "Changed who may share connections", "Stopped sharing a connection"]))
		})))

	it("gives others' connections no buttons, and your own a Share step only while you may", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const connections = yield* workflows.connections
			const members = yield* workflows.members
			const open = viewerOf(members, yield* workflows.workspace)
			const card = (id: string, viewer = open) => accountCard(connections.find((c) => c.id === id)!, null, viewer)
			expect(card("crm-sales")).toMatchObject({ owner: "Shared by Jonah Okafor", can: [] })
			expect(card("crm-sales").secondary).toBeUndefined()
			expect(card("tasks-ops")).toMatchObject({ owner: "Yours, not shared", secondary: { label: "Share with the workspace" } })
			expect(card("api-orders").secondary).toEqual({ label: "Stop sharing" })
			expect(byOwner(connections, "tariq")[0]?.owner).toBe("tariq")
			const closed = viewerOf(members, yield* workflows.setSharing("nobody"))
			expect(card("tasks-ops", closed).secondary).toBeUndefined()
			expect(card("api-orders", closed).secondary).toEqual({ label: "Stop sharing" })
			expect(sharingNote(connections, closed)).toBe("Sharing connections is turned off for this workspace.")
		})))

	it("shares a connection from a phone, and sets who may share on Allowed apps", () =>
		phone(Effect.gen(function* () {
			const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
			const router = yield* Router.Router
			yield* router.navigate("/connections")
			yield* play.expect(Locator.text("Shared by Jonah Okafor", { exact: false })).toExist()
			yield* play.expect(role("button", { name: "Stop sharing" })).toHaveCount(2)
			yield* play.fire(Locator.make("the first Share", (root) => Locator.all(root, role("button", { name: "Share with the workspace" })).slice(0, 1)), "press", press)
			yield* play.expect(role("button", { name: "Stop sharing" })).toHaveCount(3)
			yield* router.navigate("/apps")
			yield* play.fire(role("button", { name: /^Who may share a connection/u }), "press", press)
			yield* play.fire(role("radio", { name: "Nobody" }), "press", press)
			yield* router.navigate("/connections")
			yield* play.expect(Locator.text("Sharing connections is turned off for this workspace.")).toExist()
			yield* play.expect(role("button", { name: "Share with the workspace" })).toBeAbsent()
		})))
})
