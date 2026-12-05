import type { Html } from "effect/ui/html"
import { type VideoChapter, VideoPlayer } from "../../../../src/VideoPlayer.ts"

export const Lesson = <M>(h: Html.H<M>, src: string, chapters: ReadonlyArray<VideoChapter>, finished: () => M) =>
	VideoPlayer(h, {
		props: { label: "Lesson 3: Forms", src, width: 1920, height: 1080, chapters },
		onEmit: { ReachedChapter: () => undefined, Finished: () => finished() },
	})
