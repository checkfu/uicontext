import { Accordion, Disclosure } from "../../../src/native/Accordion.ts"
import { screen } from "../demo.ts"

export default screen(
	(h, s) => Accordion(h, {
		boxed: true,
		items: [{ value: "refunds", title: "How do refunds work?" }, { value: "seats", title: "Can I add seats mid-month?", meta: "Billing" }, { value: "export", title: "How do I export my data?" }],
		open: s.get<ReadonlyArray<string>>("faq", ["refunds"]),
		onOpenChange: s.set("faq"),
		panel: (item) => h.text.children(item.value === "refunds" ? "Refunds go back to the card within 5 to 10 days." : item.value === "seats" ? "Yes. You pay for the days left in the month." : "Settings, then Export, sends a file by email."),
	}),
	(h, s) => Disclosure(h, { title: "Advanced options", open: s.get("advanced", false), onOpenChange: s.set("advanced"), children: h.text.children("Retry failed charges after 3 days.") }),
)
