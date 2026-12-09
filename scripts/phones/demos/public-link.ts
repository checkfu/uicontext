import { PublicLink } from "../../../src/native/PublicLink.ts"
import { padded } from "../demo.ts"

export default padded((h) => PublicLink(h, {
	props: { id: "weekly-sales", url: "https://example.com/p/weekly-sales-7f3k", title: "Weekly sales", can: ["share"], indexing: false },
}))
