import type { LinkPreview } from "../../../domain/MessageCard.ts"

// What links in a reply point to, as the other apps in the workspace answer for the person looking: a card for
// what they may read, nothing for the rest (a private page, a site outside the workspace). A card follows its
// thing: the sample's label proofs move from review to done a minute after the page first asks.

const sample: ReadonlyArray<{ readonly card: LinkPreview; readonly later?: { readonly after: number; readonly state: string } }> = [
	{
		card: { url: "https://tracker.northfield.example/issues/NF-212", site: "Issue tracker", title: "NF-212 Label proofs for the holiday blend", description: "The printer needs final art by Thursday.", state: "In review" },
		later: { after: 60_000, state: "Done" },
	},
	{ card: { url: "https://docs.northfield.example/weekly-plan", site: "Docs", title: "Weekly plan", description: "Holiday blend ships Dec 7. Label proofs due Thursday." } },
	{ card: { url: "https://help.northfield.example/tickets/4127", site: "Help desk", title: "#4127 Bag arrived split", description: "Dana Whitfield. The refund waits on your approval.", state: "Open" } },
]

/** The cards for `urls` the person may read, `elapsed` milliseconds after the first ask. */
export const sampleLinkCards = (urls: ReadonlyArray<string>, elapsed: number): ReadonlyArray<LinkPreview> =>
	urls.flatMap((url) => {
		const found = sample.find((s) => s.card.url === url)
		if (found === undefined) return []
		return [found.later !== undefined && elapsed >= found.later.after ? { ...found.card, state: found.later.state } : found.card]
	})
