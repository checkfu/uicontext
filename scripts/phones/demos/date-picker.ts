import { DatePicker } from "../../../src/native/DatePicker.ts"
import { padded } from "../demo.ts"

export default padded((h) =>
	DatePicker(h, {
		props: {
			label: "Target date",
			value: "2027-03-31",
			period: "quarter",
			periods: ["day", "month", "quarter", "half", "year"],
			presets: [
				{ label: "Tomorrow", words: "tomorrow" },
				{ label: "End of this week", words: "end of week" },
			],
			today: "2026-12-07",
			locale: "en-US",
		},
	}),
)
