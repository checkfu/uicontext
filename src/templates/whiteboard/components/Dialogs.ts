import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "../../../Button.ts"
import { CopyButton } from "../../../CopyButton.ts"
import { Dialog, DialogBody } from "../../../Dialog.ts"
import { Avatar } from "../../../Glyph.ts"
import { formatKeys } from "../../../Kbd.ts"
import { SegmentedControl } from "../../../SegmentedControl.ts"
import { Switch } from "../../../Switch.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, density, font, space, stroke, weight, family } from "../../../tokens.stylex.ts"
import type { BoardMember, LinkAccess } from "../domain/Board.ts"
import { formatNumber } from "../../../domain/Format.ts"
import { localeOf } from "../../../Locale.ts"
import { type ExportFormat, exportFormats } from "../../../canvas/ExportFile.ts"

// The board's dialogs: Share (the link, who it lets in, and the people here), Export (a preview, its
// options, and a PNG or SVG file), and the keyboard shortcuts.

const styles = stylex.create({
	field: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	link: {
		flexGrow: 1,
		minWidth: 0,
		height: `calc(${density.control} + 4px)`,
		paddingInline: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.controlLine,
		borderRadius: corner.control,
		backgroundColor: color.hover,
		color: color.fg,
		fontFamily: family.mono,
		fontSize: { default: font.xs, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	label: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	hint: { margin: 0, fontSize: font.xs, color: color.muted },
	people: { display: "grid", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	person: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, minHeight: 36 },
	personName: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: font.sm },
	role: { flexShrink: 0, fontSize: font.xs, color: color.muted },
	live: { display: "inline-flex", alignItems: "center", gap: space.xxs, flexShrink: 0, fontSize: font.xs, color: color.success },
	dot: { width: 6, height: 6, borderRadius: corner.pill, backgroundColor: color.success },
	preview: {
		display: "grid",
		placeItems: "center",
		height: 220,
		padding: space.sm,
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: color.hover,
		backgroundImage: "repeating-conic-gradient(rgb(0 0 0 / 0.05) 0 25%, transparent 0 50%)",
		backgroundSize: "16px 16px",
	},
	previewImage: { display: "block", maxWidth: "100%", maxHeight: 204, objectFit: "contain" },
	stack: { display: "grid", gap: space.md },
	toggles: { display: "grid", gap: space.sm },
	toggle: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, fontSize: font.sm },
	size: { fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	keys: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", columnGap: space.lg, rowGap: space.xs, margin: 0, fontSize: font.sm },
	keyName: { margin: 0, color: color.fg },
	keyValue: { margin: 0, color: color.muted, fontFamily: family.mono, fontSize: font.xs, textAlign: "end" },
	keyGroup: { gridColumnStart: "1", gridColumnEnd: "-1", marginTop: space.sm, fontSize: font.xs, fontWeight: weight.semibold, color: color.faint },
})

export const ShareDialog = <M>(h: Html.H<M>, options: {
	readonly open: boolean
	readonly url: string
	readonly access: LinkAccess
	readonly me: BoardMember
	readonly members: ReadonlyArray<BoardMember>
	readonly invites: ReadonlyArray<string>
	readonly invite: string
	readonly onAccess: (access: LinkAccess) => M
	readonly onInviteText: (text: string) => M
	readonly onInvite: M
	readonly onClose: M
}) => Dialog(h, {
	key: "share",
	open: options.open,
	onOpenChange: () => options.onClose,
	title: "Share this board",
	description: "Everyone with access sees changes as they happen.",
	children: [
		DialogBody(h, [h.div.key("stack").attrs(sx(styles.stack)).children(
			h.div.key("link").attrs(sx(styles.field)).children(
				h.input.attrs({ "aria-label": "Board link", readonly: "readonly", ...sx(styles.link) }).value(options.url),
				CopyButton(h, { key: "copy-link", props: { value: options.url, label: "Copy link", accessibleName: "Copy board link" } }),
			),
			h.div.key("access").attrs({ role: "group", "aria-labelledby": "wb-access" }).children(
				h.p.attrs({ id: "wb-access", ...sx(styles.label) }).children("People with the link"),
				SegmentedControl(h, {
					key: "access", label: "People with the link", size: "sm", value: options.access,
					options: [{ value: "edit", label: "Can edit" }, { value: "view", label: "Can view" }, { value: "off", label: "No access" }],
					onChange: (value) => options.onAccess(value as LinkAccess),
				}),
			),
			h.form.key("invite").attrs(sx(styles.field)).on("submit", options.onInvite, { preventDefault: true }).children(
				h.input.attrs({ type: "email", placeholder: "Invite by email", "aria-label": "Invite by email", ...sx(styles.link) }).value(options.invite).on("input", ({ value }) => options.onInviteText(value)),
				Button(h, { size: "sm", type: "submit" }).disabled(!/^\S+@\S+\.\S+$/u.test(options.invite.trim())).children("Invite"),
			),
			h.ul.key("people").attrs({ "aria-label": "People on this board", ...sx(styles.people) }).children(
				h.li.key(options.me.id).attrs(sx(styles.person)).children(Avatar(h, { id: options.me.id, name: options.me.name }, 28), h.span.attrs(sx(styles.personName)).children(`${options.me.name} (you)`), h.span.attrs(sx(styles.role)).children("Owner")),
				options.members.map((m) => h.li.key(m.id).attrs(sx(styles.person)).children(
					Avatar(h, { id: m.id, name: m.name }, 28),
					h.span.attrs(sx(styles.personName)).children(m.name),
					h.span.attrs(sx(styles.live)).children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot) }), "Here now"),
					h.span.attrs(sx(styles.role)).children("Can edit"),
				)),
				options.invites.map((email) => h.li.key(email).attrs(sx(styles.person)).children(
					Avatar(h, { id: email, name: email }, 28),
					h.span.attrs(sx(styles.personName)).children(email),
					h.span.attrs(sx(styles.role)).children("Invited"),
				)),
			),
		)]),
	],
})

export type { ExportFormat }

const formatNames: Record<ExportFormat, string> = { png: "PNG", jpeg: "JPG", webp: "WebP", svg: "SVG", pdf: "PDF" }

export const ExportDialog = <M>(h: Html.H<M>, options: {
	readonly open: boolean
	readonly preview: string | null
	readonly size: { readonly w: number; readonly h: number } | null
	readonly background: boolean
	readonly dark: boolean
	readonly scale: number
	readonly format: ExportFormat
	readonly selectedOnly: boolean
	readonly hasSelection: boolean
	readonly onBackground: (on: boolean) => M
	readonly onDark: (on: boolean) => M
	readonly onSelectedOnly: (on: boolean) => M
	readonly onScale: (scale: number) => M
	readonly onFormat: (format: ExportFormat) => M
	readonly onDownload: M
	/** copy the image as a PNG, where the browser can */
	readonly onCopy: M
	readonly onClose: M
}) => {
	const px = options.size === null ? "" : `${formatNumber(Math.round(options.size.w * options.scale), localeOf(h, undefined) ?? "en-US")} × ${formatNumber(Math.round(options.size.h * options.scale), localeOf(h, undefined) ?? "en-US")} px`
	const toggle = (key: string, label: string, checked: boolean, on: (v: boolean) => M) =>
		h.label.key(key).attrs(sx(styles.toggle)).children(label, Switch(h, { key, checked, onToggle: on }))
	return Dialog(h, {
		key: "export",
		open: options.open,
		onOpenChange: () => options.onClose,
		title: "Export image",
		size: "lg",
		children: [
			DialogBody(h, [h.div.key("stack").attrs(sx(styles.stack)).children(
				h.div.key("preview").attrs(sx(styles.preview)).children(options.preview === null
					? h.p.attrs(sx(styles.hint)).children("Nothing to export yet. Draw something first.")
					: h.img.attrs({ src: options.preview, alt: "Export preview", ...sx(styles.previewImage) })),
				h.div.key("toggles").attrs(sx(styles.toggles)).children(
					toggle("bg", "Background", options.background, options.onBackground),
					toggle("dark", "Dark mode", options.dark, options.onDark),
					options.hasSelection && toggle("only", "Only selected", options.selectedOnly, options.onSelectedOnly),
					h.div.key("format").attrs(sx(styles.toggle)).children(
						h.span.children("Format"),
						SegmentedControl(h, { key: "format", label: "Format", size: "sm", value: options.format, options: exportFormats.map((f) => ({ value: f, label: formatNames[f] })), onChange: (v) => options.onFormat(exportFormats.find((f) => f === v) ?? "png") }),
					),
					// an SVG or a PDF has no pixels: it scales with whatever shows it
					options.format !== "svg" && options.format !== "pdf" && h.div.key("scale").attrs(sx(styles.toggle)).children(
						h.span.children("Scale"),
						SegmentedControl(h, { key: "scale", label: "Scale", size: "sm", value: String(options.scale), options: [{ value: "1", label: "1×" }, { value: "2", label: "2×" }, { value: "3", label: "3×" }], onChange: (v) => options.onScale(Number(v)) }),
					),
					options.format !== "svg" && options.format !== "pdf" && px !== "" && h.p.key("px").attrs(sx(styles.size)).children(`${formatNames[options.format]} size ${px}`),
					options.format === "jpeg" && !options.background && h.p.key("jpg").attrs(sx(styles.size)).children("A JPG has no transparency: it gets a background."),
				),
			)]),
		],
		footer: [
			Button(h, { emphasis: "outline" }).disabled(options.preview === null).on("click", options.onCopy).children("Copy as PNG"),
			Button(h, { tone: "primary" }).disabled(options.preview === null).on("click", options.onDownload).children(`Download ${formatNames[options.format]}`),
		],
	})
}

const shortcuts: ReadonlyArray<readonly [string, string] | string> = [
	"Tools",
	["Select", "1 or V"], ["Hand", "H, or hold Space"], ["Rectangle", "2 or R"], ["Diamond", "3 or D"], ["Ellipse", "4 or O"],
	["Arrow", "5 or Shift+L"], ["Line", "6 or L"], ["Draw", "7 or P"], ["Text", "8 or T"], ["Image", "9"], ["Eraser", "0 or E"],
	["Sticky note", "S"], ["Frame", "F"], ["Laser", "K"], ["Keep tool picked", "Q"],
	"Editing",
	["Undo, redo", "mod+Z, shift+mod+Z"], ["Copy, cut, paste", "mod+C, mod+X, mod+V"], ["Duplicate", "mod+D, or Alt-drag"],
	["Group, ungroup", "mod+G, shift+mod+G"], ["Bring forward, send backward", "mod+], mod+["], ["Lock", "shift+mod+L"],
	["Edit text or label", "Enter, or double-click"],
	"View",
	["Zoom to fit", "Shift+1"], ["Zoom to selection", "Shift+2"], ["Zoom in, out", "mod+=, mod+-"], ["Export", "shift+mod+E"], ["Shortcuts", "?"],
]

export const HelpDialog = <M>(h: Html.H<M>, options: { readonly open: boolean; readonly onClose: M }) => Dialog(h, {
	key: "help",
	open: options.open,
	onOpenChange: () => options.onClose,
	title: "Keyboard shortcuts",
	children: [
		DialogBody(h, [h.div.key("stack").attrs(sx(styles.stack)).children(
			h.dl.key("keys").attrs(sx(styles.keys)).children(shortcuts.flatMap((row) => typeof row === "string"
				? [h.dt.key(row).attrs(sx(styles.keyGroup)).children(row)]
				: [h.dt.key(`${row[0]}-n`).attrs(sx(styles.keyName)).children(row[0]), h.dd.key(`${row[0]}-v`).attrs(sx(styles.keyValue)).children(row[1].replaceAll(/mod\+[^\s,]+|shift\+mod\+[^\s,]+/gu, (k) => formatKeys(k.toLowerCase())))])),
		)]),
	],
})
