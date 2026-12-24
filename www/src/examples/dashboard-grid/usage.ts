import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { DashboardGrid } from "../../../../src/DashboardGrid.ts"
import type { GridLayout } from "../../../../src/DashboardGrid.core.ts"

// keep `layout` with the person's settings, and store the one `onChange` hands you
export const Home = <M>(h: Html.H<M>, layout: GridLayout, editing: boolean, signups: View.Content<M>, visitors: View.Content<M>, onChange: (layout: GridLayout) => M) =>
	DashboardGrid(h, {
		label: "Home",
		editing,
		layout,
		onChange,
		cards: [
			{ id: "signups", label: "Signups", maxWidth: 2, content: () => signups },
			{ id: "visitors", label: "Visitors by day", minWidth: 2, minHeight: 2, content: () => visitors },
		],
	})
