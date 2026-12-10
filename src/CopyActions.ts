import { Component } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { ariaKeys } from "./ActionToolbar.ts"
import { Button } from "./Button.ts"
import { browserClipboardLayer } from "./BrowserClipboard.ts"
import { type CopyAction, CopyActionsLogic, CopyActionsMessage, keysText } from "./CopyActions.core.ts"
import { iconPaths } from "./icons/paths.ts"
import { formatKeys } from "./Kbd.ts"
import { labels } from "./Locale.ts"
import { copyActionsLabels } from "./locale/en/copyActions.ts"
import { type PageKey, pageKeys } from "./PageKeys.ts"
import { type Style, sx, visuallyHidden } from "./Sx.ts"
import { color, font, icon, space } from "./tokens.stylex.ts"

// A record header's copy actions in the browser: quiet icon buttons in a named group, each with its
// shortcut in its tooltip and answered from anywhere on the page. The logic is ./CopyActions.core.ts.
//
//   CopyActions(h, { props: { label: "Copy", items: [{ id: "link", label: "Copy link", value: url, icon: "link", keys: { key: ",", mod: true, shift: true } }] },
//     onEmit: { Copied: ({ id }) => Msg.Copied({ id }) } })

export { clipboardLayer, CopyActionsEvents, CopyActionsMessage, type CopyAction, type CopyActionsProps } from "./CopyActions.core.ts"

const { t } = labels(copyActionsLabels)

const styles = stylex.create({
	root: { display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: space.xxs },
	// the mark and the check share one cell, so nothing moves when they swap
	marks: { display: "inline-grid" },
	mark: { gridRow: "1", gridColumn: "1", display: "inline-flex", alignItems: "center", justifyContent: "center" },
	hidden: { visibility: "hidden" },
	glyph: { width: 16, height: 16, flexShrink: 0 },
	check: { color: color.success },
	stroke: { fill: "none", stroke: "currentColor", strokeWidth: icon.stroke, strokeLinecap: "round", strokeLinejoin: "round" },
	quiet: { color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } } },
	failed: { color: color.danger, fontSize: font.sm, paddingInlineStart: space.xs },
})

/** A shortcut's key once Shift is down, on a US layout: Mod+Shift+, arrives as "<". */
const SHIFTED: Readonly<Record<string, string>> = { ",": "<", ".": ">", "/": "?", ";": ":", "'": "\"", "[": "{", "]": "}", "-": "_", "=": "+", "`": "~", "\\": "|" }

const rowsOf = (items: ReadonlyArray<CopyAction>) =>
	items.flatMap((item): ReadonlyArray<PageKey<typeof CopyActionsMessage.Type>> => {
		if (item.keys === undefined) return []
		const shift = item.keys.shift === true
		const message = CopyActionsMessage.PressedCopy({ id: item.id })
		const mod = item.keys.mod === true ? { mod: true } : {}
		const alternate = shift ? (SHIFTED[item.keys.key] ?? (item.keys.key.length === 1 ? item.keys.key.toUpperCase() : undefined)) : undefined
		return [item.keys.key, ...(alternate === undefined || alternate === item.keys.key ? [] : [alternate])].map((key) => ({ key, shift, message, ...mod }))
	})

const svg = <M>(h: Html.H<M>, d: string, style?: Style) =>
	h.svg.attrs({ viewBox: "0 0 24 24", "aria-hidden": "true", ...sx(styles.glyph, style) }).children(h.path.attrs({ d, ...sx(styles.stroke) }))

export const CopyActions = /* @__PURE__ */ Html.component(CopyActionsLogic).make({
	subscriptions: ($) => {
		const rows = rowsOf($.props.items)
		return [rows.length > 0 && pageKeys(rows)]
	},
	view: (h, { copied, failed }) => {
		const ghost = (h.props.emphasis ?? "ghost") === "ghost"
		const failedItem = h.props.items.find((item) => item.id === failed)
		return h.div.attrs({ role: "group", "aria-label": h.props.label, ...sx(styles.root) }).children(
			h.props.items.map((item) => {
				const done = copied === item.id
				const keys = item.keys === undefined ? undefined : keysText(item.keys)
				return Button(h, { size: "sm", emphasis: ghost ? "ghost" : "outline", iconOnly: true, ...(ghost ? { style: styles.quiet } : {}) })
					.key(item.id)
					.attrs({
						"aria-label": item.label,
						"aria-keyshortcuts": keys === undefined ? undefined : ariaKeys(keys),
						title: keys === undefined ? item.label : `${item.label} (${formatKeys(keys)})`,
						"data-testid": `copy-${item.id}`,
					})
					.on("click", CopyActionsMessage.PressedCopy({ id: item.id }))
					.children(
						h.span.attrs(sx(styles.marks)).children(
							h.span.attrs(sx(styles.mark, done && styles.hidden)).children(svg(h, iconPaths[item.icon ?? "copy"])),
							h.span.attrs(sx(styles.mark, !done && styles.hidden)).children(svg(h, iconPaths.check, styles.check)),
						),
					)
			}),
			h.span.attrs({ role: "status", ...sx(failedItem === undefined ? visuallyHidden : styles.failed) }).children(
				copied !== null ? t(h, "copyActions.copied") : failedItem === undefined ? "" : t(h, "copyActions.couldnTCopy"),
			),
		)
	},
}).pipe(Component.provide(browserClipboardLayer))
