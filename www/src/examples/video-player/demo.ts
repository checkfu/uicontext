import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"
import { VideoPlayer, type VideoChapter, type VideoCue } from "../../../../src/VideoPlayer.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.md, inlineSize: "min(100%, 48rem)" },
	said: { margin: 0, minBlockSize: "1.5em", fontSize: font.xs, color: color.muted },
})

// the kit's own launch film: a template a chapter
export const chapters: ReadonlyArray<VideoChapter> = [
	{ start: 0, label: "Intro" },
	{ start: 3, label: "Issue tracker" },
	{ start: 8, label: "Team chat" },
	{ start: 14, label: "Docs workspace" },
	{ start: 19, label: "Design tool" },
	{ start: 25, label: "Bot console" },
	{ start: 30, label: "And more" },
	{ start: 35, label: "Open source" },
]

// it has music and no speech, so the captions say what's typed on screen
export const captions: ReadonlyArray<VideoCue> = [
	{ start: 0, end: 3, text: "[Music]" },
	{ start: 3, end: 4.5, text: "npx shadcn@latest add checkfu/uicontext/issue-tracker" },
	{ start: 8, end: 10, text: "npx shadcn@latest add checkfu/uicontext/team-chat" },
	{ start: 14, end: 15, text: "npx shadcn@latest add checkfu/uicontext/doc-workspace" },
	{ start: 19, end: 20, text: "npx shadcn@latest add checkfu/uicontext/design-tool" },
	{ start: 25, end: 26, text: "npx shadcn@latest add checkfu/uicontext/bot-console" },
	{ start: 30, end: 31, text: "And much more" },
	{ start: 35, end: 41, text: "Open source. uicontext.com" },
]

const Message = UiSchema.TaggedEnum({ Reached: { index: Schema.Number }, Finished: {} })

export const LaunchFilm = Html.component({
	name: "LaunchFilm",
	model: Schema.Struct({ said: Schema.String }),
	message: Message,
}).make({
	init: () => ({ said: "" }),
	update: {
		Reached: ($, { index }) => $.evolve({ said: `Now: ${chapters[index]?.label ?? ""}` }),
		Finished: ($) => $.evolve({ said: "Watched to the end." }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			VideoPlayer(h, {
				key: "launch",
				props: { id: "launch", label: "Templates in 40 seconds", src: "/launch.mp4", poster: "/launch-poster.jpg", width: 1920, height: 1080, chapters, captions },
				onEmit: { ReachedChapter: ({ index }) => Message.Reached({ index }), Finished: () => Message.Finished() },
			}),
			h.p.attrs({ "aria-live": "polite", ...sx(styles.said) }).children(model.said),
		),
})

export const example = { title: "With chapters and captions", description: "Space or K plays, J and L skip 10 seconds, C turns on captions, F goes full screen. Point along the bar to see the time and chapter; the list under it plays from each." }
