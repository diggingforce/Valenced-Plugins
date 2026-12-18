export type HideVoiceDockMode = 'always' | 'never'

export interface Settings {
	showDisconnect: boolean
	showSoundboard: boolean
	showMute: boolean
	showDeafen: boolean
	hideNotificationsInCall: boolean
	hideVoiceDock: HideVoiceDockMode
}

export const DefaultSettings: Settings = {
	showDisconnect: true,
	showSoundboard: true,
	showMute: true,
	showDeafen: true,
	hideNotificationsInCall: false,
	hideVoiceDock: 'always',
}

export function normalizeSettings(
	raw: Partial<Settings> | undefined,
): Settings {
	return {
		showDisconnect: raw?.showDisconnect ?? DefaultSettings.showDisconnect,
		showSoundboard: raw?.showSoundboard ?? DefaultSettings.showSoundboard,
		showMute: raw?.showMute ?? DefaultSettings.showMute,
		showDeafen: raw?.showDeafen ?? DefaultSettings.showDeafen,
		hideNotificationsInCall:
			raw?.hideNotificationsInCall ?? DefaultSettings.hideNotificationsInCall,
		hideVoiceDock: raw?.hideVoiceDock === 'never' ? 'never' : 'always',
	}
}
