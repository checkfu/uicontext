import type { View } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Tabs } from "../../src/kit/Tabs.ts"
import { blockHref, blocksHref, type BlockEntry } from "./BlockCatalog.ts"
import { installCommand } from "./components.ts"
import { CommandBlock } from "./Docs.ts"
import { Icon } from "./icons.ts"
import { prerenderedPreviewAttrs } from "./PreviewAttrs.ts"

export const BlockMode = Schema.Literals(["Preview", "Code"])
type BlockMode = typeof BlockMode.Type
const items = [
	{ value: "Preview", label: "Preview", keepMounted: true },
	{ value: "Code", label: "Code" },
] as const

const styles = stylex.create({
	root: { borderWidth: 1, borderStyle: "solid", borderColor: "var(--line)", borderRadius: ".65rem", backgroundColor: "var(--surface)" },
	toolbar: {
		justifyContent: "space-between", gap: ".5rem", minHeight: "3rem", paddingBlock: ".375rem", paddingInline: ".625rem",
		borderBottomWidth: 1, borderBottomStyle: "solid", borderBottomColor: "var(--line)",
	},
	list: { backgroundColor: "var(--raised)", borderRadius: ".45rem", padding: ".125rem", gap: ".25rem" },
	tab: {
		minHeight: "1.875rem", paddingInline: ".55rem", fontSize: ".8125rem", fontWeight: 550, borderRadius: ".375rem",
		color: { default: "var(--muted)", ":hover": "var(--ink)" },
		backgroundColor: { default: "transparent", ":hover": "var(--hover)" },
	},
	current: { backgroundColor: { default: "var(--surface)", ":hover": "var(--surface)" }, borderColor: "var(--line)", color: "var(--ink)" },
})

export const BlockTabs = <M>(
	h: Html.H<M>,
	options: {
		readonly mode: BlockMode
		readonly select: (mode: BlockMode) => M
		readonly actions: View.Content<M>
		readonly preview: View.Content<M>
		readonly source: () => View.Content<M>
	},
) => h.div.attrs(prerenderedPreviewAttrs).children(
	Tabs(h, {
		label: "Block view",
		value: options.mode,
		items,
		onSelect: options.select,
		actions: options.actions,
		style: styles.root,
		toolbarStyle: styles.toolbar,
		listStyle: styles.list,
		tabStyle: styles.tab,
		currentStyle: styles.current,
		panel: (value) => value === "Preview" ? options.preview : options.source(),
	}),
)

export const BlockBack = <M>(h: Html.H<M>, href: string, label: string) =>
	h.a.attrs({ href, class: "block-back" }).children(Icon(h, "arrow", 16), label)

export const BlockDetailHeader = <M>(h: Html.H<M>, { slug, title, description }: BlockEntry & { readonly slug: string }) =>
	h.header.attr("class", "block-detail-header").children(
		BlockBack(h, blocksHref, "All blocks"),
		h.div.attr("class", "block-detail-heading").children(
			h.div.attr("class", "doc-heading").children(h.h1.children(title), h.p.children(description)),
			CommandBlock(h, installCommand(slug), `Copy install command for ${title}`),
		),
	)

export const FullBlockPreview = <M>(h: Html.H<M>, slug: string) =>
	h.a.attrs({ class: "block-full-preview", href: `${blockHref(slug)}/preview`, target: "_blank", rel: "noopener" })
		.children("Full preview", Icon(h, "diagonal", 14))
