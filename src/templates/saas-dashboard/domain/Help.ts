// Short help for the team, each article folded until it's opened. Replace them with links to your
// own help center. The browser shows every article; a phone leaves out the keyboard's.

export interface Article {
	readonly id: string
	readonly title: string
	readonly body: ReadonlyArray<string>
	/** about the keyboard and the window's panels: a phone has neither */
	readonly desktop?: boolean
	/** a last line about a shortcut, left off on a phone */
	readonly keys?: string
}

export const articles: ReadonlyArray<Article> = [
	{ id: "health", title: "How health is scored", body: [
		"Health runs from 0 to 100. Half of it is usage: how many seats signed in this month. A quarter is support: open tickets pull it down. The last quarter is payments: a failed charge costs 20 points until it goes through.",
		"Below 50, an account counts as at risk and shows on the Overview.",
	] },
	{ id: "mrr", title: "What counts as monthly recurring revenue", body: [
		"MRR is what every paying account is charged a month, after discounts. Yearly plans count a twelfth of their price. Trials count nothing until their first charge.",
		"New revenue is new accounts and added seats; lost revenue is cancelled accounts and removed seats.",
	] },
	{ id: "failed", title: "When a payment fails", body: [
		"A declined card is retried after 3, 5 and 7 days. Retry from the Overview to charge it now. An expired card can’t be retried: ask the account to update it.",
		"After the last retry the account moves to past due, and its owner is notified.",
	] },
	{ id: "tabs", title: "Working with tabs and panels", desktop: true, body: [
		"Every screen and account opens in a tab over the page. Drag a tab to reorder it, or use Alt+Shift+Left and Right; Delete closes the focused one.",
		"The side panel shows the account you picked last. ⌘. shows or hides it, ⌘B the sidebar, and F6 moves between the regions of the window.",
	] },
	{ id: "notes", title: "Writing notes about an account", body: [
		"Notes are for the team: what the customer said, what you promised, who to talk to. Everyone who can see the account can read them.",
	], keys: "⌘Enter saves a note from the field." },
]

/** The articles and lines a phone shows. */
export const phoneArticles: ReadonlyArray<Article> = articles.filter((a) => a.desktop !== true)
