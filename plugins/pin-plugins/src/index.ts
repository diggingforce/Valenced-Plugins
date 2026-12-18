import { patchOptionsSheet } from './patches/optionsSheet'
import { patchPluginsList } from './patches/pluginsList'
import SettingsComponent from './settings'
import { DefaultSettings } from './types'
import type { Settings } from './types'

export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: {
		load: true,
		default: DefaultSettings,
	},
	start({ cleanup, jsonStorage }) {
		patchOptionsSheet(cleanup, jsonStorage)
		patchPluginsList(cleanup, jsonStorage)
	},
	SettingsComponent,
})
