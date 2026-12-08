import { DashboardRoute, settingsHref } from "../routes.ts"
import type { Customer } from "./Dashboard.ts"

// What the dashboard's search finds, for both hosts: accounts by name, domain, contact or owner, and
// the screens to go to. The browser adds its help articles.

export interface ScreenHit {
	readonly id: string
	readonly label: string
	readonly hint: string
	readonly href: string
}

export const screenHits: ReadonlyArray<ScreenHit> = [
	{ id: "overview", label: "Overview", hint: "Revenue, accounts and failed payments", href: DashboardRoute.print(DashboardRoute.Overview()) },
	{ id: "customers", label: "Customers", hint: "Every account in a grid", href: DashboardRoute.print(DashboardRoute.Customers()) },
	{ id: "billing", label: "Billing", hint: "Plans, cards and invoices", href: DashboardRoute.print(DashboardRoute.Billing()) },
	{ id: "notifications", label: "Notifications", hint: "Mentions, payments and changes", href: DashboardRoute.print(DashboardRoute.Notifications()) },
	{ id: "profile", label: "Profile settings", hint: "Your name, title and time zone", href: settingsHref("profile") },
	{ id: "notify", label: "Notification settings", hint: "What reaches you, and where", href: settingsHref("notifications") },
	{ id: "team", label: "Team settings", hint: "Members, roles and invitations", href: settingsHref("team") },
]

/** Up to a dozen accounts whose name, domain, contact or owner has the words in it. */
export const matchAccounts = (customers: ReadonlyArray<Customer>, query: string) => {
	const q = query.trim().toLowerCase()
	return q === "" ? [] : customers.filter((c) => [c.name, c.domain, c.contact.name, c.contact.email, c.owner].some((field) => field.toLowerCase().includes(q))).slice(0, 12)
}

/** The screens whose name or hint has the words in it; every one before anything's typed. */
export const matchScreens = <S extends ScreenHit>(screens: ReadonlyArray<S>, query: string) => {
	const q = query.trim().toLowerCase()
	return q === "" ? screens : screens.filter((p) => p.label.toLowerCase().includes(q) || p.hint.toLowerCase().includes(q))
}
