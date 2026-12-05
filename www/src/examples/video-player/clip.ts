import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../../../src/Sx.ts"
import { VideoPlayer } from "../../../../src/VideoPlayer.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 22rem)" } })

// a screen recording attached to a bug: small, no chapters, the same controls
export const Clip = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		VideoPlayer(h, {
			key: "clip",
			props: { id: "clip", label: "screen-recording.mp4", src: "/launch.mp4", width: 1920, height: 1080 },
			onEmit: { ReachedChapter: () => undefined, Finished: () => undefined },
		}),
	)

export const example = { title: "A clip in a thread", description: "Without chapters or captions it's just the player, at any size; the controls wrap their time and speed into the room there is.", order: 1 }
