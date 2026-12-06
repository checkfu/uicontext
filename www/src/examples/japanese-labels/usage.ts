import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { LocaleProvider } from "../../../../src/Locale.ts"
import { ja } from "../../../../src/locale/ja.ts"

// Pass the Japanese labels to the provider; a key it lacks stays English.
export const Japanese = <M>(h: Html.H<M>, app: View.Content<M>) =>
	LocaleProvider(h, { props: { locale: "ja-JP", labels: ja }, view: (l) => h.div.attrs({ lang: l.locale, dir: l.direction }).children(app) })
