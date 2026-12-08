import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Badge } from "../../../../src/Badge.ts"
import { DescriptionList } from "../../../../src/DescriptionList.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 36rem)" } })

// an order's details, as a support agent or the customer sees them
export const OrderDetails = <M>(h: Html.H<M>) =>
		h.div.attrs(sx(styles.wrap)).children(
			DescriptionList(h, {
				label: "Order details",
				boxed: true,
				items: [
					{ term: "Order", value: "#10482", copy: "10482" },
					{ term: "Status", value: Badge(h, { tone: "success", dot: true }).children("Shipped") },
					{ term: "Total", value: "$1,284.00", hint: "Paid with card ending 4242" },
					{ term: "Ship to", value: "Đặng Thị Ngọc Hân, 18 Rue des Écoles, 75005 Paris, France" },
					{ term: "Tracking", value: "1Z 999 AA1 01 2345 6784", copy: "1Z999AA10123456784" },
				],
			}),
		)

export const example = { title: "Order details", uses: "badge" }
