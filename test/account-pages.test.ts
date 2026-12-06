import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Faq } from "../src/blocks/marketing/Sections.ts"
import { Billing, type BillingProps } from "../src/blocks/saas/Billing.ts"
import { deliverableDetail } from "../src/Deliverable.ts"
import { diffStatText } from "../src/DiffStat.ts"
import { ar } from "../src/locale/ar.ts"
import { fr } from "../src/locale/fr.ts"
import { ja } from "../src/locale/ja.ts"
import { SettingsBody, SettingsSection } from "../src/Settings.ts"
import { toolCallSummary } from "../src/ToolCallGroup.ts"
import { run, ssr } from "./kit-harness.ts"

const Quiet = UiSchema.TaggedEnum({ Noop: {} })

// A marketing site and its signed-in account area, built from the blocks: a FAQ with no Model, a
// plan change the billing page confirms, one h1 per page, and counts in the reader's language.

const QuestionsPage = Html.component({ name: "QuestionsPage", model: Schema.Struct({}), message: Quiet }).make({
	init: () => ({}),
	update: { Noop: ($) => $.model },
	view: (h) =>
		Faq(h, {
			title: "Questions",
			items: [
				{ question: "Is there a free plan?", answer: "Yes, for up to three people." },
				{ question: "Can I cancel?", answer: "Any time." },
			],
		}),
})

const billing: BillingProps = {
	currency: "USD",
	plan: { name: "Clinic", amount: 24, period: "monthly", seats: 3, renews: "January 6", status: "active" },
	usage: [],
	card: null,
	billingEmail: "billing@fernwood.test",
	invoices: [],
}

const SettingsPage = Html.component({ name: "SettingsPage", model: Schema.Struct({}), message: Quiet }).make({
	init: () => ({}),
	update: { Noop: ($) => $.model },
	view: (h) =>
		SettingsBody(h, {
			title: "Settings",
			children: [
				SettingsBody(h, { title: "Profile", headingLevel: 2, children: [SettingsSection(h, { headingLevel: 3, title: "Photo", children: [] })] }),
				SettingsBody(h, { title: "Notifications", headingLevel: 2, children: [] }),
			],
		}),
})

const reading = (labels: object, locale: string) => ({ reads: { locale: { locale, direction: "ltr", labels } } })

describe("account pages", () => {
	it("opens a question without a Model to keep it in", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(QuestionsPage, {})
				yield* TestHost.settle
				const trigger = () => root.all(Locator.tag("button")).find((b) => Locator.textOf(b).includes("Can I cancel?"))!
				expect(trigger().attrs?.["aria-expanded"]).toBe("false")
				Locator.fire(trigger(), "click", {})
				yield* TestHost.settle
				expect(trigger().attrs?.["aria-expanded"]).toBe("true")
			}),
		))

	it("says a plan change is under way, then that it's done, or why it isn't", async () => {
		expect(await ssr(Billing, { ...billing, outcome: { _tag: "Pending", request: "plan" } })).toContain("Changing…")
		expect(await ssr(Billing, { ...billing, outcome: { _tag: "Accepted", request: "plan" } })).toContain("You’re on Clinic, billed monthly.")
		expect(await ssr(Billing, { ...billing, outcome: { _tag: "Refused", request: "plan", reason: "Your card was declined." } })).toContain("Your card was declined.")
	})

	it("gives a page made of page blocks one h1", async () => {
		const html = await ssr(SettingsPage, {})
		expect(html.match(/<h1/gu)).toHaveLength(1)
		expect(html.match(/<h2/gu)).toHaveLength(2)
		expect(html).toContain("<h3")
	})

	it("counts in the reader's language", () => {
		expect(toolCallSummary([{ id: "a", kind: "read", name: "read", status: "done" }, { id: "b", kind: "read", name: "read", status: "done" }] as never, "fr-FR", reading(fr, "fr-FR"))).toBe("Lecture de 2 fichiers")
		expect(diffStatText(3, 0, "ja-JP", reading(ja, "ja-JP"))).toBe("3 行追加")
		expect(deliverableDetail({ _tag: "Slides", slides: [{}, {}] } as never, "ar", reading(ar, "ar"))).toBe("شريحتان")
		// and in English without a provider
		expect(diffStatText(1, 0)).toBe("1 line added")
	})
})
