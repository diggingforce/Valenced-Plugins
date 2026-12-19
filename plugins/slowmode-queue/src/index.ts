import { patchChatBar } from './patches/chatBar'
import { patchSlowmodeSend } from './patches/sendPatch'
import { clearAllQueues, setQueueStorage } from './queue'
import SettingsComponent from './settings'
import { DefaultSettings } from './types'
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
		setQueueStorage(jsonStorage)
		cleanup(() => {
			clearAllQueues()
			setQueueStorage(null)
		})
		patchSlowmodeSend(cleanup)
		patchChatBar(cleanup)
	},
	stop({ plugin }) {
		clearAllQueues()
		plugin.requireReload()
	},
	SettingsComponent,
})
