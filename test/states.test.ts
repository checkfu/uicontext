import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import {
	describeRejection,
	EmptyState,
	ErrorBanner,
	ErrorBannerEvents,
	ErrorBannerMessage,
	rejectionTag,
	sentenceOf,
	type RejectionCopy,
} from "../src/States.ts"
import { SkeletonList } from "../src/Skeleton.ts"
import { run, ssr, textOf } from "./kit-harness.ts"
import { withAgent } from "./agent-harness.ts"

const copy = {
	NotAnAdministrator: { sentence: "Only admins can change spend limits.", nextStep: "Ask an admin to raise it." },
	ConnectionExpired: {
		sentence: "Your calendar connection expired.",
		nextStep: "Reconnect it to keep syncing.",
		action: "Reconnect",
		tone: "warning",
	},
	OutOfCredits: { sentence: "You're out of credits.", action: "Add credits", href: "/settings/billing" },
	IssueNotInTriage: { sentence: "Already handled by someone else.", quiet: true },
} satisfies Record<string, RejectionCopy>

const PageMessage = UiSchema.TaggedEnum({ Acted: { rejection: Schema.String }, Dismissed: {} })

const Page = Html.component({
	name: "Page",
	props: Schema.Struct({ initial: Schema.NullOr(Schema.String) }),
	model: Schema.Struct({ rejection: Schema.NullOr(Schema.String), acted: Schema.Array(Schema.String) }),
	message: PageMessage,
}).make({
	init: ($) => ({ rejection: $.props.initial, acted: [] }),
	update: {
		Acted: ($, { rejection }) => $.evolve({ acted: (a) => [...a, rejection] }),
		Dismissed: ($) => $.evolve({ rejection: null }),
	},
	view: (h, model) =>
		h.div.children(
			ErrorBanner(h, {
				props: { agentId: "err", rejection: model.rejection, copy, dismissible: true },
				onEmit: {
					RequestedAction: ({ rejection }) => PageMessage.Acted({ rejection }),
					RequestedDismiss: () => PageMessage.Dismissed(),
				},
			}),
			h.output.children(`acted=${model.acted.join("|")}`),
		),
})

describe("K-STATES", () => {
	it("maps a rejection tag to its sentence and next step, with a fallback", () => {
		expect(describeRejection(copy, "NotAnAdministrator").sentence).toBe("Only admins can change spend limits.")
		expect(describeRejection(copy, "Unheard").sentence).toBe("That didn't work.")
		expect(describeRejection(copy, "Unheard", { sentence: "Nope." }).sentence).toBe("Nope.")
	})

	it("renders the sentence and next step on the server, never the raw tag", async () => {
		const html = await ssr(ErrorBanner, { rejection: "NotAnAdministrator", copy })
		expect(html).toContain('role="alert"')
		expect(textOf(html)).toBe("Only admins can change spend limits. Ask an admin to raise it.")
		const link = await ssr(ErrorBanner, { rejection: "OutOfCredits", copy })
		expect(link).toMatch(/<a [^>]*href="\/settings\/billing"/)
		const quiet = await ssr(ErrorBanner, { rejection: "IssueNotInTriage", copy })
		expect(textOf(quiet)).toBe("")
		const none = await ssr(ErrorBanner, { rejection: null, copy })
		expect(none).toContain('role="status"')
	})

	it("story: the next step and dismiss are requests for the app", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(ErrorBanner, { rejection: "ConnectionExpired", copy, dismissible: true })
					s.send(ErrorBannerMessage.ClickedAction()).emitted(
						ErrorBannerEvents.RequestedAction({ rejection: "ConnectionExpired" }),
					)
					s.send(ErrorBannerMessage.ClickedDismiss()).emitted(
						ErrorBannerEvents.RequestedDismiss({ rejection: "ConnectionExpired" }),
					)
				}),
			),
		))

	it("agents read the sentence, take the next step, and dismiss", () =>
		run(
			Effect.gen(function* () {
				const { snapshot, act, root } = yield* withAgent(
					Page,
					{ initial: "ConnectionExpired" },
					{ allow: ["ErrorBanner.*"] },
				)
				expect(yield* snapshot("err")).toEqual({
					id: "err",
					component: "ErrorBanner",
					label: "Error: ConnectionExpired",
					state: {
						rejection: "ConnectionExpired",
						sentence: "Your calendar connection expired.",
						nextStep: "Reconnect it to keep syncing.",
						action: "Reconnect",
					},
					actions: [{ name: "ClickedAction" }, { name: "ClickedDismiss" }],
				})
				yield* act([{ id: "err", action: "ClickedAction" }])
				yield* TestHost.settle
				expect(root.text()).toContain("acted=ConnectionExpired")
				const result = yield* act([{ id: "err", action: "ClickedDismiss" }])
				expect(result.results[0].after.rejection).toBeNull()
				yield* TestHost.settle
				expect(root.text()).not.toContain("Your calendar connection expired.")
			}),
		))

	it("offers no agent action for a link next step", () =>
		run(
			Effect.gen(function* () {
				const { snapshot } = yield* withAgent(Page, { initial: "OutOfCredits" }, { allow: ["ErrorBanner.*"] })
				expect((yield* snapshot("err")).actions).toEqual([{ name: "ClickedDismiss" }])
			}),
		))

	it("a placeholder list is one busy status; empty states say what to do", async () => {
		const Loading = Html.component({ name: "Loading", model: Schema.Null, message: Schema.Never }).make({
			init: () => null,
			update: {},
			view: (h) =>
				h.div.children(
					SkeletonList(h, { label: "Loading members", shape: "rows", count: 2 }),
					EmptyState(h, { title: "No connectors yet", hint: "Connect an app to use it here." }),
				),
		})
		const html = await ssr(Loading, {})
		expect(html).toContain('role="status"')
		expect(html).toContain('aria-busy="true"')
		// the placeholder says what's loading once, in words a screen reader reads
		expect(textOf(html)).toBe("Loading members No connectors yet Connect an app to use it here.")
	})
})

describe("K-STATES failure sentences", () => {
	it("finds the rejection's tag whatever wraps it", () => {
		expect(rejectionTag("PageNotFound")).toBe("PageNotFound")
		expect(rejectionTag({ _tag: "SessionOver" })).toBe("SessionOver")
		expect(rejectionTag({ _tag: "Rejected", rejection: { _tag: "NotOwner" } })).toBe("NotOwner")
		expect(rejectionTag({ _tag: "Denied", error: { _tag: "Unauthorized" } })).toBe("Unauthorized")
		expect(rejectionTag({ _tag: "Failed", reason: { _tag: "PermissionMissing" } })).toBe("PermissionMissing")
		expect(rejectionTag({ _tag: "Rejected" })).toBeUndefined()
		expect(rejectionTag(null)).toBeUndefined()
		expect(rejectionTag("")).toBeUndefined()
	})

	it("says the app's sentence for it, or the fallback", () => {
		const words = { NotOwner: "Only the owner can.", Limit: { sentence: "You hit the limit.", tone: "warning" as const } }
		expect(sentenceOf(words, { _tag: "Rejected", rejection: { _tag: "NotOwner" } })).toBe("Only the owner can.")
		expect(sentenceOf(words, "Limit")).toBe("You hit the limit.")
		expect(sentenceOf(words, "toString")).toBe("That didn't work. Try again.")
		expect(sentenceOf(words, new Error("boom"), "Couldn't save.")).toBe("Couldn't save.")
	})
})
