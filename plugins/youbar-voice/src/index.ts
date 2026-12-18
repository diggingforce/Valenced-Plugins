import { patchVoiceDock } from './patches/voiceDock'
import { patchYouBar } from './patches/youBar'
import SettingsComponent from './settings'
import { DefaultSettings } from './types'
import { initVoiceHelpers } from './voice'
import type { Settings } from './types'

export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: {
		load: true,
		default: DefaultSettings,
	},
	start({ cleanup, jsonStorage, plugin }) {
		if (plugin.startedLate) {
			plugin.requireReload()
			return
		}
		initVoiceHelpers(cleanup)
		patchYouBar(cleanup, jsonStorage)
		patchVoiceDock(cleanup, jsonStorage)
	},
	stop({ plugin }) {
		plugin.requireReload()
	},
	SettingsComponent,
})
