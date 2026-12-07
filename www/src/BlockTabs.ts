import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Tabs } from "../../src/Tabs.ts"
import { blockHref, blocksHref, type BlockEntry } from "./BlockCatalog.ts"
import { installCommand } from "./components.ts"
import { CommandBlock, NativeLabel } from "./Docs.ts"
import { blockNative } from "../../scripts/hosts.ts"
import { Icon } from "./icons.ts"
import { PageActions } from "./PageActions.ts"
import { prerenderedPreviewAttrs } from "./PreviewAttrs.ts"
import { detail, heading } from "./blockStyles.ts"
import { sx } from "../../src/Sx.ts"
import { color } from "../../src/tokens.stylex.ts"

export const BlockMode = Schema.Literals(["Preview", "Code", "Native"])
type BlockMode = typeof BlockMode.Type
const items = [
	{ value: "Preview", label: "Preview", keepMounted: true },
	{ value: "Code", label: "Code" },
	{ value: "Native", label: "Native" },
] as const

const styles = stylex.create({
	root: { borderWidth: 1, borderStyle: "solid", borderColor: color.line, borderRadius: ".65rem", backgroundColor: color.panel },
	toolbar: {
		justifyContent: "space-between", gap: ".5rem", minHeight: "3rem", paddingBlock: ".375rem", paddingInline: ".625rem",
		borderBottomWidth: 1, borderBottomStyle: "solid", borderBottomColor: color.line,
	},
	list: { backgroundColor: color.selected, borderRadius: ".45rem", padding: ".125rem", gap: ".25rem" },
	tab: {
		minHeight: "1.875rem", paddingInline: ".55rem", fontSize: ".8125rem", fontWeight: 500, borderRadius: ".375rem",
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
	},
	current: { backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.panel } }, borderColor: color.line, color: color.fg },
})

export const BlockTabs = <M>(
	h: Html.H<M>,
	options: {
		readonly mode: BlockMode
		readonly select: (mode: BlockMode) => M
		readonly actions: View.Content<M>
		readonly preview: View.Content<M>
		readonly source: () => View.Content<M>
		/** the native app, drawn on a phone, for a template that has one */
		readonly native?: (() => View.Content<M>) | undefined
	},
) => h.div.attrs(prerenderedPreviewAttrs).children(
	Tabs(h, {
		label: "Block view",
		value: options.mode,
		items: items.filter((item) => item.value !== "Native" || options.native !== undefined),
		onChange: options.select,
		actions: options.actions,
		style: styles.root,
		toolbarStyle: styles.toolbar,
		listStyle: styles.list,
		tabStyle: styles.tab,
		currentStyle: styles.current,
		panel: (value) => value === "Preview" ? options.preview : value === "Native" && options.native !== undefined ? options.native() : options.source(),
	}),
)

export const BlockBack = <M>(h: Html.H<M>, href: string, label: string) =>
	h.a.attrs({ href, "data-block-back": "", ...sx(detail.link, detail.back) }).children(Icon(h, "arrow", 16, detail.backIcon), label)

/** A full preview's way back to its page: a small pill above the block or app, never over it. */
export const PreviewBack = <M>(h: Html.H<M>, href: string, label: string) =>
	h.div.attrs(sx(detail.backBar)).children(
		h.a.attrs({ href, "data-block-back": "", ...sx(detail.link, detail.back, detail.pill) }).children(Icon(h, "arrow", 14, detail.backIcon), label),
	)

/** A block's or template's install command, and its phone screens' when it has them. */
export const HeaderInstall = <M>(h: Html.H<M>, slug: string, title: string, phone: boolean) =>
	h.div.attrs(sx(heading.installs)).children(
		CommandBlock(h, installCommand(slug), `Copy install command for ${title}`, heading.command),
		phone && h.div.attrs(sx(heading.native)).children(
			NativeLabel(h),
			CommandBlock(h, installCommand(`${slug}-native`), `Copy native install command for ${title}`, heading.command),
		),
	)

export const BlockDetailHeader = <M>(h: Html.H<M>, { slug, title, description }: BlockEntry & { readonly slug: string }) =>
	h.header.attrs(sx(detail.header)).children(
		BlockBack(h, blocksHref, "All blocks"),
		h.div.attrs(sx(heading.intro, heading.detail)).children(
			h.div.attrs(sx(heading.text)).children(h.div.attrs(sx(heading.titleRow)).children(h.h1.attrs(sx(heading.title)).children(title), PageActions(h, blockHref(slug))), h.p.attrs(sx(heading.lede)).children(description)),
			HeaderInstall(h, slug, title, Object.hasOwn(blockNative, slug)),
		),
	)

export const FullBlockPreview = <M>(h: Html.H<M>, slug: string, fixture?: string) =>
	h.a.attrs({ ...sx(detail.link), href: `${blockHref(slug)}/preview${fixture === undefined ? "" : `/${fixture}`}`, target: "_blank", rel: "noopener" })
		.children("Full preview", Icon(h, "diagonal", 14))
