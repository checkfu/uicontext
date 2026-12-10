import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { CustomerRequests } from "../../../../src/CustomerRequests.ts"
import { sx } from "../../../../src/Sx.ts"

// a name with no spaces, a long request, right-to-left words, a customer with no plan, a seven-figure
// total and a backend's refusal, in a column as narrow as a phone's
const styles = stylex.create({ column: { inlineSize: 300 } })

const Message = UiSchema.TaggedEnum({ Added: {}, Removed: { id: Schema.String } })

export const CustomerRequestsWorstCase = (h: Html.H<typeof Message.Type>) =>
	h.div.attrs(sx(styles.column)).children(CustomerRequests(h, {
		requests: [
			{ id: "a", customer: "NorthwesternRegionalPediatricAndFamilyDentalPartnersGroup", meta: "Clinic · Mina · 3 weeks ago", body: "We run eleven chairs across four sites and every front desk keeps its own calendar, so a patient who moves from one site to another loses their recall reminders, their notes about anxiety and the hold on their next cleaning. We need one booking history per patient across all sites, with the reminder schedule following them wherever they book next." },
			{ id: "b", customer: "مخبز الياسمين", meta: "Shop · Tomas", body: "نريد طلبات متكررة كل يوم جمعة." },
			{ id: "c", customer: "Ann's", body: "Yes." },
		],
		demand: { customers: 1_240, revenue: 3_412_750 },
		onAdd: Message.Added(),
		onRemove: (id) => Message.Removed({ id }),
		problem: "The server didn’t answer. Try again.",
	}))

export const example = { title: "Worst case" }
