import SettingsComponent from './settings'
import { startTracking } from './tracker'
import { DefaultSettings } from './types'
import type { Settings } from './types'

export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: {
		load: true,
		default: DefaultSettings,
	},
	start({ cleanup, jsonStorage }) {
		startTracking(cleanup, jsonStorage)
	},
	SettingsComponent,
})
