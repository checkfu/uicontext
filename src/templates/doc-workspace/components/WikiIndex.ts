import { Component } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import type { Item, Property } from "../../../domain/Record.ts"
import { ancestorsOf } from "../../../PageTree.ts"
import { sx } from "../../../Sx.ts"
import { color, font, space, typography } from "../../../tokens.stylex.ts"
import { teamspaceOf } from "../domain/Brain.ts"
import { people, type Workspace } from "../domain/Doc.ts"
import { verificationState } from "./VerifiedBadge.ts"
import { formatCount, formatNumber } from "../../../domain/Format.ts"
import { only } from "../../../Emit.ts"

// A wiki's database of pages: every page under it (or, on the company wiki, every wiki page in the
// workspace) with its owner, whether it's verified, its teamspace and when it last changed. Pages
// that need a look sort first. A row opens its page; owners and verification change on the page.

const fields = (workspace: Workspace): ReadonlyArray<Property> => [
	{ key: "owner", label: "Owner", kind: "person", options: people.filter((p) => p.kind === "person").map((p) => ({ value: p.id, label: p.name })) },
	{ key: "until", label: "Verified until", kind: "date" },
	{ key: "status", label: "Status", kind: "select", options: [
		{ value: "verified", label: "Verified", tone: "blue" }, { value: "expiring", label: "Expires soon", tone: "orange" },
		{ value: "expired", label: "Expired", tone: "red" }, { value: "none", label: "Not verified", tone: "gray" },
	] },
	{ key: "teamspace", label: "Teamspace", kind: "select", options: workspace.teamspaces.map((t) => ({ value: t.id, label: `${t.icon} ${t.name}` })) },
	{ key: "edited", label: "Last edited", kind: "date" },
]

// The grid loads after the page draws; its place keeps its height meanwhile, so nothing moves when
// it arrives.
const DataGrid = Component.lazy("DataGrid", () => import("../../../DataGrid.ts").then((module) => module.DataGrid))

const order: Record<string, number> = { expired: 0, expiring: 1, none: 2, verified: 3 }

/** The rows a wiki lists. */
export const wikiRows = (workspace: Workspace, wiki: string, everywhere: boolean, now: string): ReadonlyArray<Item> =>
	workspace.pages
		.filter((p) => p.id !== wiki && (everywhere ? workspace.info[p.id]?.kind === "wiki" : ancestorsOf(workspace.pages, p.id).includes(wiki)))
		.map((p): Item => {
			const info = workspace.info[p.id]
			const state = verificationState(info?.verification, now)
			return {
				id: p.id,
				title: `${p.icon ?? "📄"} ${p.title || "Untitled"}`,
				values: {
					owner: info?.owner ?? info?.author ?? null,
					until: info?.verification?.until?.slice(0, 10) ?? null,
					status: state,
					teamspace: teamspaceOf({ tree: workspace.pages, teamspaces: workspace.teamspaces }, p.id)?.id ?? null,
					edited: info?.editedAt.slice(0, 10) ?? null,
				},
			}
		})
		.sort((a, b) => (order[String(a.values["status"])] ?? 9) - (order[String(b.values["status"])] ?? 9) || a.title.localeCompare(b.title))

const styles = stylex.create({
	root: { display: "grid", gap: space.md, marginTop: space.xxl },
	head: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
	title: { margin: 0, fontSize: font.lg, fontFamily: typography.sectionFamily, fontWeight: typography.sectionWeight, letterSpacing: typography.sectionTracking },
	meta: { color: color.muted, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	stage: { minWidth: 0 },
	height: (height: string) => ({ height }),
})

export const WikiIndex = <M>(h: Html.H<M>, options: {
	readonly wiki: string
	readonly workspace: Workspace
	readonly everywhere: boolean
	readonly now: string
	readonly onOpen: (page: string) => M
}) => {
	const rows = wikiRows(options.workspace, options.wiki, options.everywhere, options.now)
	if (rows.length === 0) return null
	const attention = rows.filter((r) => r.values["status"] === "expired" || r.values["status"] === "expiring").length
	const fmt = (n: number) => formatNumber(n, "en")
	return h.section.attrs({ "aria-labelledby": `wiki-${options.wiki}`, ...sx(styles.root) }).children(
		h.div.attrs(sx(styles.head)).children(
			h.h2.attrs({ id: `wiki-${options.wiki}`, ...sx(styles.title) }).children(options.everywhere ? "All wiki pages" : "Pages in this wiki"),
			h.span.attrs(sx(styles.meta)).children(`${formatCount(rows.length, "page")}${attention === 0 ? "" : ` · ${fmt(attention)} need a look`}`),
		),
		h.div.attrs(sx(styles.stage, styles.height(`${Math.min(rows.length, 14) * 37 + 46}px`))).children(DataGrid(h, {
			key: `wiki:${options.wiki}`,
			props: {
				label: options.everywhere ? "All wiki pages" : "Pages in this wiki",
				agentId: `doc-workspace-wiki:${options.wiki}`,
				records: rows,
				fields: fields(options.workspace),
				view: { order: ["owner", "status", "until", "teamspace", "edited"], widths: { owner: 150, status: 130, until: 130, teamspace: 150, edited: 120 } },
				title: { label: "Page", width: 260 },
				selectable: false,
				openable: true,
				readOnly: "Owners and verification change on each page",
				rowHeight: 37,
			},
			onEmit: only({
				RequestedOpen: ({ item }) => options.onOpen(item),
			}),
		})),
	)
}
