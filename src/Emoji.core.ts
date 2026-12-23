import { Schema } from "effect"

// The emoji a team picks from, by name and keyword, and the ":name" search the composer offers. No
// host: the browser picker (./Emoji.ts) and the terminal composer both read it.

export interface EmojiEntry {
	readonly emoji: string
	/** the name people type after a colon: "tada" */
	readonly name: string
	readonly category: EmojiCategory
	/** other words that find it */
	readonly keywords: ReadonlyArray<string>
}

export const EmojiCategory = /* @__PURE__ */ Schema.Literals(["frequent", "people", "nature", "food", "activity", "travel", "objects", "symbols"])
export type EmojiCategory = typeof EmojiCategory.Type

export const EMOJI_CATEGORIES: ReadonlyArray<{ readonly id: EmojiCategory; readonly label: string; readonly icon: string }> = [
	{ id: "frequent", label: "Frequently used", icon: "🕘" },
	{ id: "people", label: "Smileys and people", icon: "😀" },
	{ id: "nature", label: "Animals and nature", icon: "🌿" },
	{ id: "food", label: "Food and drink", icon: "🍕" },
	{ id: "activity", label: "Activities", icon: "⚽" },
	{ id: "travel", label: "Travel and places", icon: "✈️" },
	{ id: "objects", label: "Objects", icon: "💡" },
	{ id: "symbols", label: "Symbols", icon: "✅" },
]

// emoji, name, keywords; grouped by category
const table: Readonly<Record<Exclude<EmojiCategory, "frequent">, ReadonlyArray<readonly [string, string, string?]>>> = {
	people: [
		["😀", "grinning", "smile happy"], ["😃", "smiley", "happy"], ["😄", "smile", "happy laugh"], ["😁", "grin", "teeth"],
		["😆", "laughing", "lol"], ["😅", "sweat_smile", "relief phew"], ["😂", "joy", "lol tears laugh"], ["🙂", "slightly_smiling", "ok fine"],
		["😉", "wink", ""], ["😊", "blush", "happy shy"], ["😍", "heart_eyes", "love"], ["🥰", "smiling_hearts", "love"],
		["😘", "kissing_heart", "love"], ["😎", "sunglasses", "cool"], ["🤓", "nerd", "geek"], ["🤔", "thinking", "hmm question"],
		["🤨", "raised_eyebrow", "skeptical"], ["😐", "neutral", "meh"], ["😑", "expressionless", ""], ["🙄", "eye_roll", "whatever"],
		["😬", "grimacing", "awkward yikes"], ["😮", "open_mouth", "wow surprised"], ["😲", "astonished", "shock"], ["🥱", "yawning", "tired"],
		["😴", "sleeping", "zzz"], ["😌", "relieved", ""], ["😛", "tongue", "silly"], ["🤤", "drooling", ""],
		["😢", "cry", "sad tear"], ["😭", "sob", "sad crying"], ["😤", "triumph", "huff"], ["😡", "rage", "angry mad"],
		["🤯", "mind_blown", "exploding head"], ["😳", "flushed", "embarrassed"], ["🥺", "pleading", "please"], ["😱", "scream", "fear"],
		["🤗", "hugging", "hug"], ["🤫", "shushing", "quiet secret"], ["🤭", "hand_over_mouth", "oops"], ["🫡", "salute", "yes sir"],
		["🫠", "melting", "hot embarrassed"], ["🙃", "upside_down", "sarcasm"], ["😇", "innocent", "angel halo"], ["🤠", "cowboy", ""],
		["🥳", "partying", "party celebrate birthday"], ["🤒", "sick", "ill thermometer"], ["🤧", "sneezing", "sick"], ["😷", "mask", "sick"],
		["👍", "+1", "thumbsup yes agree like"], ["👎", "-1", "thumbsdown no"], ["👏", "clap", "applause bravo"], ["🙌", "raised_hands", "hooray yay"],
		["🙏", "pray", "please thanks thank you"], ["🤝", "handshake", "deal agree"], ["👋", "wave", "hello hi bye"], ["✌️", "v", "peace victory"],
		["🤞", "crossed_fingers", "luck hope"], ["👌", "ok_hand", "ok perfect"], ["👀", "eyes", "look watching"], ["🧠", "brain", "smart"],
		["💪", "muscle", "strong flex"], ["🫶", "heart_hands", "love"], ["🤙", "call_me", "shaka"], ["✋", "raised_hand", "stop high five"],
	],
	nature: [
		["🐶", "dog", "puppy"], ["🐱", "cat", "kitten"], ["🦊", "fox", ""], ["🐻", "bear", ""], ["🐼", "panda", ""], ["🐨", "koala", ""],
		["🦁", "lion", ""], ["🐸", "frog", ""], ["🐙", "octopus", ""], ["🦄", "unicorn", "magic"], ["🐝", "bee", "busy"], ["🐢", "turtle", "slow"],
		["🐌", "snail", "slow"], ["🦋", "butterfly", ""], ["🐛", "bug", "insect"], ["🌱", "seedling", "grow plant"], ["🌲", "evergreen", "tree"], ["🌵", "cactus", ""],
		["🌸", "cherry_blossom", "flower spring"], ["🌻", "sunflower", ""], ["🍀", "four_leaf_clover", "luck"], ["🍁", "maple_leaf", "fall autumn"],
		["☀️", "sunny", "sun weather"], ["🌧️", "rain", "weather"], ["⛈️", "storm", "thunder weather"], ["❄️", "snowflake", "cold winter"],
		["🌈", "rainbow", ""], ["🌊", "wave", "ocean sea"], ["🔥", "fire", "lit hot"], ["⭐", "star", ""], ["🌙", "moon", "night"], ["⚡", "zap", "lightning fast"],
	],
	food: [
		["☕", "coffee", "cafe espresso"], ["🍵", "tea", ""], ["🧋", "bubble_tea", "boba"], ["🍺", "beer", "cheers"], ["🍷", "wine", ""],
		["🥂", "clinking_glasses", "cheers celebrate"], ["🍕", "pizza", "lunch"], ["🍔", "hamburger", "burger lunch"], ["🌮", "taco", "lunch"],
		["🍣", "sushi", "lunch"], ["🍜", "ramen", "noodles lunch"], ["🥗", "salad", "lunch"], ["🥐", "croissant", "breakfast"],
		["🥯", "bagel", "breakfast"], ["🍩", "doughnut", "donut"], ["🍪", "cookie", ""], ["🎂", "birthday", "cake"], ["🍰", "cake", ""],
		["🍎", "apple", "fruit"], ["🍋", "lemon", "fruit"], ["🥑", "avocado", ""], ["🌶️", "hot_pepper", "spicy"], ["🍿", "popcorn", "watching drama"], ["🧁", "cupcake", ""],
	],
	activity: [
		["🎉", "tada", "party celebrate hooray congrats"], ["🎊", "confetti", "party celebrate"], ["🎈", "balloon", "party"], ["🎁", "gift", "present"],
		["🏆", "trophy", "win award"], ["🥇", "first_place", "gold medal win"], ["🎯", "dart", "bullseye goal target"], ["⚽", "soccer", "football"],
		["🏀", "basketball", ""], ["🎾", "tennis", ""], ["🏃", "running", "run"], ["🚴", "bike", "cycling"], ["🧘", "yoga", "calm"],
		["🎮", "video_game", "gaming"], ["🎲", "game_die", "dice"], ["🎧", "headphones", "music focus heads down"], ["🎵", "musical_note", "music"],
		["🎨", "art", "design paint"], ["🎬", "clapper", "movie action"], ["📸", "camera_flash", "photo"],
	],
	travel: [
		["✈️", "airplane", "flight travel"], ["🚀", "rocket", "launch ship"], ["🚗", "car", ""], ["🚲", "bicycle", "bike"], ["🚆", "train", ""],
		["🚢", "ship", "boat"], ["🗺️", "map", ""], ["📍", "round_pushpin", "location pin"], ["🏠", "house", "home wfh"], ["🏢", "office", "building work"],
		["🏝️", "island", "vacation holiday ooo"], ["🌴", "palm_tree", "vacation ooo holiday"], ["⛰️", "mountain", ""], ["🏖️", "beach", "vacation"],
		["🌍", "earth", "globe world"], ["🗽", "statue_of_liberty", ""], ["🎡", "ferris_wheel", ""], ["⛺", "tent", "camping"],
	],
	objects: [
		["💡", "bulb", "idea"], ["📌", "pushpin", "pin"], ["📎", "paperclip", "attachment"], ["📝", "memo", "note write"], ["📅", "calendar", "date"],
		["📆", "spiral_calendar", "schedule"], ["⏰", "alarm_clock", "time"], ["⏳", "hourglass", "waiting"], ["💻", "computer", "laptop"],
		["🖥️", "desktop", "monitor"], ["📱", "iphone", "phone mobile"], ["⌨️", "keyboard", ""], ["🔒", "lock", "private secure"], ["🔑", "key", ""],
		["🔧", "wrench", "fix tool"], ["🔨", "hammer", "build"], ["🛠️", "tools", "fix build"], ["🧪", "test_tube", "test experiment"],
		["📦", "package", "ship release box"], ["📈", "chart_up", "growth metrics"], ["📉", "chart_down", "decline"], ["📊", "bar_chart", "stats"],
		["🔔", "bell", "notification"], ["🔕", "no_bell", "mute"], ["📣", "mega", "announcement"], ["💬", "speech_balloon", "comment chat"],
		["📞", "phone", "call"], ["🎙️", "microphone", "podcast"], ["📚", "books", "docs read"], ["💰", "moneybag", "money"],
	],
	symbols: [
		["✅", "white_check_mark", "done yes ok check"], ["☑️", "ballot_box_with_check", "done"], ["✔️", "heavy_check_mark", "done"],
		["❌", "x", "no wrong cancel"], ["⚠️", "warning", "careful"], ["🚫", "no_entry", "blocked forbidden"], ["❓", "question", "?"], ["❗", "exclamation", "!"],
		["💯", "100", "perfect"], ["❤️", "heart", "love like"], ["🧡", "orange_heart", ""], ["💛", "yellow_heart", ""], ["💚", "green_heart", ""],
		["💙", "blue_heart", ""], ["💜", "purple_heart", ""], ["🖤", "black_heart", ""], ["💔", "broken_heart", "sad"], ["✨", "sparkles", "new shiny"],
		["🔴", "red_circle", "live recording"], ["🟢", "green_circle", "online go"], ["🟡", "yellow_circle", "away"], ["➕", "heavy_plus", "add"],
		["🔁", "repeat", "again"], ["🆕", "new", ""], ["🆗", "ok", ""], ["🔜", "soon", ""], ["♻️", "recycle", ""], ["🏁", "checkered_flag", "finish done"],
	],
}

/** Every emoji the picker offers, in category order. */
export const EMOJI: ReadonlyArray<EmojiEntry> = (Object.entries(table) as ReadonlyArray<[Exclude<EmojiCategory, "frequent">, ReadonlyArray<readonly [string, string, string?]>]>)
	.flatMap(([category, rows]) => rows.map(([emoji, name, words]) => ({
		emoji, name, category, keywords: (words ?? "").split(" ").filter((w) => w !== ""),
	})))

/** What a team reaches for most: the picker's first tab and a message's quick reactions. */
export const FREQUENT_EMOJI: ReadonlyArray<string> = ["👍", "❤️", "😂", "🎉", "👀", "🙏", "✅", "🔥", "🚀", "💯", "🤔", "😅"]

const byEmoji = new Map(EMOJI.map((e) => [e.emoji, e]))
const byName = new Map(EMOJI.map((e) => [e.name, e]))

/** The name an emoji goes by, for labels: "tada" for 🎉. */
export const emojiName = (emoji: string) => byEmoji.get(emoji)?.name.replaceAll("_", " ") ?? emoji

/** The emoji a ":name:" stands for, or undefined. */
export const emojiOf = (name: string) => byName.get(name.toLowerCase())?.emoji

/**
 * The emoji whose name or a keyword starts with `query`, best first: names that start with it, then
 * names that contain it, then keywords. An empty query finds nothing.
 */
export const emojiMatches = (query: string, limit = 48): ReadonlyArray<EmojiEntry> => {
	const q = query.trim().toLowerCase().replace(/^:/u, "").replaceAll(" ", "_")
	if (q === "") return []
	const starts = EMOJI.filter((e) => e.name.startsWith(q))
	const contains = EMOJI.filter((e) => !e.name.startsWith(q) && e.name.includes(q))
	const words = EMOJI.filter((e) => !e.name.includes(q) && e.keywords.some((k) => k.startsWith(q.replaceAll("_", " "))))
	return [...starts, ...contains, ...words].slice(0, limit)
}

/** The ":query" just before the caret, two letters or more, as people type ":ta" for 🎉; or null. */
export const emojiQuery = (draft: string, caret?: number | null): string | null =>
	/(?:^|\s):([a-z0-9_+-]{2,})$/u.exec(draft.slice(0, caret ?? draft.length))?.[1] ?? null

/** The draft with a known ":name:" just closed before the caret made its emoji, and the caret after it; or null. */
export const closedEmoji = (draft: string, caret: number | null | undefined) => {
	const at = Math.min(caret ?? draft.length, draft.length)
	const [, name] = /(?:^|\s):([a-z0-9_+-]+):$/iu.exec(draft.slice(0, at)) ?? []
	const emoji = name === undefined ? undefined : emojiOf(name)
	if (name === undefined || emoji === undefined) return null
	const before = draft.slice(0, at - name.length - 2) + emoji
	return { text: before + draft.slice(at), caret: before.length }
}

/** The draft with the ":query" before the caret replaced by the emoji, and the caret after it. */
export const insertEmoji = (draft: string, caret: number | null | undefined, emoji: string) => {
	const at = Math.min(caret ?? draft.length, draft.length)
	const before = draft.slice(0, at).replace(/:([a-z0-9_+-]*)$/u, `${emoji} `)
	const after = draft.slice(at)
	return { text: before + (after.startsWith(" ") ? after.slice(1) : after), caret: before.length }
}

/** What the panel lists for a query and a category: the matches, one category, or frequent ones. */
export const emojiShown = (query: string, category: EmojiCategory): ReadonlyArray<EmojiEntry> =>
	query.trim() !== ""
		? emojiMatches(query, 60)
		: category === "frequent"
			? FREQUENT_EMOJI.flatMap((e) => byEmoji.get(e) ?? [])
			: EMOJI.filter((e) => e.category === category)

// --- a workspace's own emoji ---------------------------------------------------------------------------

/** An emoji a workspace added itself: `:name:` in a message or a reaction shows its picture. */
export const CustomEmoji = /* @__PURE__ */ Schema.Struct({
	/** the name between the colons: "shipit" */
	name: Schema.String,
	/** the picture's URL */
	image: Schema.String,
})
export type CustomEmoji = typeof CustomEmoji.Type

/** The custom emoji a reaction or a `:name:` stands for, if the workspace has it. */
export const customEmojiOf = (emoji: string, custom: ReadonlyArray<CustomEmoji>): CustomEmoji | undefined =>
	emoji.startsWith(":") && emoji.endsWith(":") ? custom.find((c) => `:${c.name}:` === emoji) : undefined

/** Text cut around the custom emoji it names: its words, and each emoji where its `:name:` was. */
export const splitCustomEmoji = (text: string, custom: ReadonlyArray<CustomEmoji>): ReadonlyArray<string | CustomEmoji> => {
	if (custom.length === 0 || !text.includes(":")) return [text]
	const parts: Array<string | CustomEmoji> = []
	const shortcode = /:[a-z0-9_+-]+:/gu
	let from = 0
	for (let match = shortcode.exec(text); match !== null; match = shortcode.exec(text)) {
		const emoji = customEmojiOf(match[0], custom)
		if (emoji === undefined) {
			// "10:30:shipit:": the closing colon may open the next one
			shortcode.lastIndex = match.index + match[0].length - 1
			continue
		}
		if (match.index > from) parts.push(text.slice(from, match.index))
		parts.push(emoji)
		from = match.index + match[0].length
	}
	if (from < text.length) parts.push(text.slice(from))
	return parts
}

/** The custom emoji whose names hold the query (":ship" or "ship"), all of them for no query. */
export const customEmojiShown = (query: string, custom: ReadonlyArray<CustomEmoji>): ReadonlyArray<CustomEmoji> => {
	const q = query.trim().toLowerCase().replaceAll(":", "")
	return q === "" ? custom : custom.filter((c) => c.name.includes(q))
}
