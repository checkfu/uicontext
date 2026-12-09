import { SampleEmail } from "../../../src/native/SampleEmail.ts"
import { padded } from "../demo.ts"

export default padded((h) => SampleEmail(h, {
	props: {
		from: "billing@harbor.example", subject: "Invoice NW-4471 overdue",
		body: "Hi,\n\nThe invoice below is 14 days overdue.\n\nInvoice number: NW-4471\nAmount due: $1,290.00\nDue date: Nov 18, 2026\n\nThanks,\nHarbor billing",
		marked: [{ label: "Invoice number", value: "NW-4471" }],
	},
}))
