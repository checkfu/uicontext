import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Resizable } from "../../../../src/Resizable.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, density, font, leading, space, tracking } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	frame: {
		inlineSize: "100%",
		blockSize: 320,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		overflow: "hidden",
	},
	list: { margin: 0, padding: space.xs, listStyle: "none" },
	row: { display: "grid", gap: space.xxs, paddingBlock: space.sm, paddingInline: space.md, borderRadius: corner.tag, fontSize: font.sm },
	current: { backgroundColor: color.selected },
	from: { fontWeight: 600, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	subject: { color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	message: { padding: space.xl, display: "grid", gap: space.md, alignContent: "start" },
	title: { margin: 0, fontSize: font.lg, fontWeight: 600, letterSpacing: tracking.title },
	body: { margin: 0, fontSize: font.base, lineHeight: leading.prose, color: color.muted, maxInlineSize: "65ch" },
	folders: { padding: space.md, display: "grid", gap: space.xs, alignContent: "start", fontSize: font.sm },
	// a finger gets a whole row
	folder: { color: color.muted, textDecoration: "none", paddingBlock: { default: space.xs, "@media (pointer: coarse)": 0 }, lineHeight: { default: null, "@media (pointer: coarse)": density.control }, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
})

const mail = [
	{ id: "1", from: "Mira Patel", subject: "Q3 launch checklist: two items left" },
	{ id: "2", from: "Ben Okafor", subject: "Re: Checkout errors since the 5 PM deploy" },
	{ id: "3", from: "Billing", subject: "Your invoice for November is ready" },
	{ id: "4", from: "Aleksandra Wiśniewska-Kowalczyk", subject: "Contract review: redlines on sections 4 and 7 attached" },
]

// a mail app: folders fold away, the list and the message share the rest; sizes come back after a reload
export const MailLayout = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.frame)).children(
		Resizable(h, {
			label: "Mail",
			storageKey: "docs-mail-layout",
			panels: [
				{
					id: "folders", label: "Folders", defaultSize: 20, min: 14, max: 30, collapsible: true,
					content: h.nav.attrs({ "aria-label": "Folders", ...sx(styles.folders) }).children(["Inbox", "Sent", "Drafts", "Archive"].map((f) => h.a.key(f).attrs({ href: `#${f.toLowerCase()}`, ...sx(styles.folder) }).children(f))),
				},
				{
					id: "list", label: "Messages", defaultSize: 32, min: 22, max: 50,
					content: h.ul.attrs(sx(styles.list)).children(
						mail.map((m, i) =>
							h.li.key(m.id).attrs(sx(styles.row, i === 1 && styles.current)).children(h.span.attrs(sx(styles.from)).children(m.from), h.span.attrs(sx(styles.subject)).children(m.subject))),
					),
				},
				{
					id: "message", label: "Message", defaultSize: 48, min: 30,
					content: h.article.attrs(sx(styles.message)).children(
						h.h3.attrs(sx(styles.title)).children("Re: Checkout errors since the 5 PM deploy"),
						h.p.attrs(sx(styles.body)).children("Rolled back the payment client. Error rate is back under 0.1%. I'll write up what happened tomorrow morning, and we can decide whether the retry change goes out again on Thursday."),
					),
				},
			],
		}),
	)

export const example = {
	title: "Mail",
	description: "Drag a handle, or focus it and use the arrow keys. Double-click the first handle, or press Enter on it, to fold the folders away. Reload: the sizes stay.",
	stage: "fill",
}
