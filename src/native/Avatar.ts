import * as Native from "@effect/ui-native/Native"
import { initials } from "../domain/Format.ts"
import { agentMark, agentSpark, inCallMark } from "../icons/paths.ts"
import { PathIcon } from "./Icon.ts"
import { alpha, type Theme, themed, themeOf, trackOf } from "./Theme.ts"

// Avatar on a phone: a person's picture, or their initials on a color fixed by their id, with an
// optional presence dot. Until the picture loads, or if it fails, the initials show. An agent is a
// rounded square with the agent mark. A screen reader hears the name and the presence: "Ada, away".
//
//   Avatar(h, { id: "ada", name: "Ada Lovelace", image: "https://…/ada.jpg", presence: "active" })

export type AvatarSize = "xs" | "sm" | "md" | "lg" | "xl"
export type AvatarPresence = "active" | "away" | "dnd" | "offline"

export interface AvatarOptions {
	/** A stable id. It picks the color, so one person keeps theirs everywhere. */
	readonly id: string
	/** The full name: the initials come from it, and it names the avatar. */
	readonly name: string
	/** A picture's URL, shown in place of the initials once it loads. */
	readonly image?: string | undefined
	/** Whether they're here: a dot on the avatar's corner, and a word in its name. */
	readonly presence?: AvatarPresence | undefined
	/** In a call: a headphones badge takes the dot's place, and "in a call" joins its name. */
	readonly inCall?: boolean | undefined
	/** An agent: a rounded square with the agent mark. */
	readonly agent?: boolean | undefined
	/** Names this avatar among others in the same view. */
	readonly key?: string | undefined
	/** 20, 24, 32, 40 or 64pt; `sm` by default. */
	readonly size?: AvatarSize | undefined
	/** Leave the avatar out for a screen reader, when its name is already written beside it. */
	readonly decorative?: boolean | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

const presenceWords: Record<AvatarPresence, string> = { active: "online", away: "away", dnd: "do not disturb", offline: "offline" }

/** What a screen reader hears for an avatar: "Ada Lovelace, away". */
export const avatarLabel = (person: { readonly name: string; readonly presence?: AvatarPresence | undefined; readonly inCall?: boolean | undefined }): string =>
	[person.name, person.inCall === true ? "in a call" : null, person.presence === undefined ? null : presenceWords[person.presence]].filter((w) => w !== null).join(", ")

// the browser's eight hues, so a person is the same color on both hosts
const HUES = [215, 255, 330, 15, 38, 150, 185, 280] as const

/** The color an id picks: the same person is the same color in every list. */
export const avatarHue = (id: string): number => {
	let hash = 0
	for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0
	return hash % HUES.length
}

const hex = (h: number, s: number, l: number) => {
	const a = (s / 100) * Math.min(l / 100, 1 - l / 100)
	const f = (n: number) => {
		const k = (n + h / 30) % 12
		const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
		return Math.round(c * 255).toString(16).padStart(2, "0")
	}
	return `#${f(0)}${f(8)}${f(4)}`
}

// a pale tint with ink of the same hue: a screen of people stays calm and still tells them apart
const hueOf = (t: Theme, id: string) => {
	const h = HUES[avatarHue(id)]!
	return t.scheme === "dark" ? { tile: hex(h, 30, 22), ink: hex(h, 70, 82) } : { tile: hex(h, 70, 93), ink: hex(h, 45, 30) }
}

const SIZES = {
	xs: { box: 20, font: 9, dot: 6, mark: 13 },
	sm: { box: 24, font: 10, dot: 7, mark: 16 },
	md: { box: 32, font: 12, dot: 9, mark: 20 },
	lg: { box: 40, font: 15, dot: 11, mark: 26 },
	xl: { box: 64, font: 24, dot: 14, mark: 40 },
} as const

/** An avatar's width and height at a size, in points. */
export const avatarBox = (size: AvatarSize): number => SIZES[size].box

const styles = themed((t) => ({
	// sized to the tile, so the presence dot sits on its corner and a row can center it
	face: { flexShrink: 0 },
	tile: {
		alignItems: "center",
		justifyContent: "center",
		overflow: "hidden",
		borderRadius: t.corner.pill,
		// a hairline inside the edge, so a light picture doesn't melt into a light screen
		borderWidth: t.stroke.hairline,
		borderColor: alpha(t.scheme === "dark" ? t.color.accentFg : t.color.fg, 0.08),
	},
	agent: { backgroundColor: t.color.raised, borderColor: t.color.lineStrong },
	initials: { fontWeight: t.weight.semibold },
	image: { position: "absolute", top: 0, start: 0, width: "100%", height: "100%" },
	// the dot sits on the corner with a ring of the surface around it, so it reads on any picture
	dot: { position: "absolute", end: -2, bottom: -2, borderRadius: t.corner.pill, borderWidth: 2, borderColor: t.color.panel, backgroundColor: t.color.panel, boxSizing: "content-box" },
	mark: { flex: 1, borderRadius: t.corner.pill },
	// here and busy are filled; away and offline are rings
	active: { backgroundColor: t.color.success },
	away: { borderWidth: 2, borderColor: t.color.caution },
	dnd: { backgroundColor: t.color.danger },
	call: { alignItems: "center", justifyContent: "center", backgroundColor: t.color.success },
	offline: { borderWidth: 2, borderColor: t.color.faint },
} as const))

const agentRadius = (t: Theme, size: AvatarSize) =>
	({ xs: t.corner.tag, sm: t.corner.control - 1, md: t.corner.control, lg: t.corner.control + 3, xl: t.corner.card + 4 })[size]

// the platform's image view, sized and clipped by its frame; a picture that fails leaves the initials under it
const image = Native.defineView(() => new Native.Element<any, never, {}, "avatarImage">("avatarImage"), {
	viewName: "RCTImageView",
	defaults: { resizeMode: "cover", overflow: "hidden" },
})

/** A picture or initials, with a presence dot when `presence` is set. */
export const Avatar = <M>(h: Native.H<M>, options: AvatarOptions) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const size = options.size ?? "sm"
	const dims = SIZES[size]
	const agent = options.agent === true
	const { tile, ink } = agent ? { tile: theme.color.raised, ink: theme.color.fg } : hueOf(theme, options.id)
	const face = h.view
		.style({ ...s.tile, ...(agent ? { ...s.agent, borderRadius: agentRadius(theme, size) } : {}), width: dims.box, height: dims.box, backgroundColor: tile })
		.children(
			agent
				? PathIcon(h, `${agentMark}${agentSpark}`, { size: dims.mark, fill: ink })
				// initials fill a circle of a fixed size: the reader's text size would push them out of it
				: h.text.style({ ...s.initials, fontSize: dims.font, letterSpacing: trackOf(theme, "label", dims.font), color: ink }).prop("numberOfLines", 1).prop("allowFontScaling", false).children(initials(options.name)),
			options.image === undefined ? null : (image as Native.Element<M, never, {}, "avatarImage">).style(s.image).prop("source", [{ uri: options.image }]),
		)
	const root = h.view
		.style({ ...s.face, width: dims.box, height: dims.box })
		.prop("testID", options.testID)
		.children(
			face,
			options.inCall === true
				? h.view.style({ ...s.dot, ...s.call, width: dims.dot + 5, height: dims.dot + 5 }).children(PathIcon(h, inCallMark, { size: Math.round((dims.dot + 5) * 0.7), color: theme.color.accentFg, strokeWidth: 2.6 }))
				: options.presence === undefined ? null : h.view.style({ ...s.dot, width: dims.dot, height: dims.dot }).children(h.view.style({ ...s.mark, ...s[options.presence] })),
		)
	const named =
		options.decorative === true
			? root.prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true)
			: root.prop("accessible", true).prop("role", "img").prop("accessibilityLabel", avatarLabel(options))
	return options.key === undefined ? named : named.key(options.key)
}
