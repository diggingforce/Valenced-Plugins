import { ToastActionCreators } from '@valenced/discord/actions'
import { Dispatcher } from '@valenced/discord/common/flux'
import { Stores } from '@valenced/discord/flux'
import { getModules, lookupModule } from '@valenced/modules/finders'
import {
	createFilterGenerator,
	FilterScopes,
	withProps,
} from '@valenced/modules/finders/filters'
import {
	getModuleDependencies,
	isModuleInitialized,
} from '@valenced/modules/metro'
import { useEffect, useState } from 'react'
import type { Filter, FilterGenerator } from '@valenced/modules/finders/filters'
import type { PluginApi } from '@valenced/plugins/types'
import type { Settings } from './types'

interface FluxStoreLike {
	addChangeListener?: (fn: () => void) => void
	removeChangeListener?: (fn: () => void) => void
}

interface SelectedChannelStoreLike extends FluxStoreLike {
	getVoiceChannelId?: () => string | null | undefined
}

interface RTCConnectionStoreLike extends FluxStoreLike {
	getChannelId?: () => string | null | undefined
}

interface MediaEngineStoreLike extends FluxStoreLike {
	isSelfMute?: () => boolean
	isSelfDeaf?: () => boolean
}

interface ChannelLike {
	id?: string
	guild_id?: string
	name?: string
}

interface ChannelStoreLike {
	getChannel?: (id: string) => ChannelLike | undefined
}

interface AudioActions {
	toggleSelfMute?: () => void
	toggleSelfDeaf?: () => void
}

interface VoiceChannelActions {
	disconnect?: () => void
	selectVoiceChannel?: (channelId: string | null) => void
}

interface SoundboardPickerModule {
	openSoundboardSoundPickerActionSheet?: (...args: unknown[]) => void
	showSoundboardSoundPickerActionSheet?: (...args: unknown[]) => void
}

type WithModuleId = FilterGenerator<
	(targetId: number) => Filter<{
		Result: Record<string, unknown>
		Scopes: [typeof FilterScopes.Uninitialized, typeof FilterScopes.Initialized]
	}>
>

const withModuleId = createFilterGenerator(
	([targetId], id) => id === targetId,
	([targetId]) => `youbarVoice.id(${targetId})`,
	FilterScopes.Uninitialized | FilterScopes.Initialized,
) as WithModuleId

export interface VoiceStateSnapshot {
	channelId: string | null
	guildId: string | undefined
	muted: boolean
	deafened: boolean
}

let cachedAudio: AudioActions | undefined
let cachedSoundboardPicker: SoundboardPickerModule | undefined

export function initVoiceHelpers(
	cleanup: PluginApi<{ jsonStorage: Settings }>['cleanup'],
): void {
	cachedAudio = undefined
	cachedSoundboardPicker = undefined
	cleanup(
		() => {
			cachedAudio = undefined
			cachedSoundboardPicker = undefined
		},
		getModules(
			withProps<AudioActions>('toggleSelfMute', 'toggleSelfDeaf'),
			mod => {
				cachedAudio = mod
			},
		),
		getModules(
			withProps<SoundboardPickerModule>('showSoundboardSoundPickerActionSheet'),
			mod => {
				cachedSoundboardPicker = mod
			},
		),
	)
}

function getAudioActions(): AudioActions | undefined {
	if (cachedAudio) return cachedAudio
	const [mod] = lookupModule(
		withProps<AudioActions>('toggleSelfMute', 'toggleSelfDeaf'),
	)
	if (mod) cachedAudio = mod
	return mod
}

function getSoundboardPicker(): SoundboardPickerModule | undefined {
	if (cachedSoundboardPicker) return cachedSoundboardPicker

	const [initialized] = lookupModule(
		withProps<SoundboardPickerModule>('showSoundboardSoundPickerActionSheet'),
	)
	if (initialized) {
		cachedSoundboardPicker = initialized
		return initialized
	}

	// Lazy-loaded until first open, so look it up through useSoundboardConfig's deps.
	const [, sbConfigId] = lookupModule(withProps('SoundboardButtonLocation'))
	if (typeof sbConfigId === 'number') {
		const deps = getModuleDependencies(sbConfigId) ?? []
		for (const depId of deps) {
			if (isModuleInitialized(depId)) continue
			try {
				const [dep] = lookupModule(withModuleId(depId), {
					initialize: true,
					returnNamespace: true,
				})
				const candidate = dep as SoundboardPickerModule | undefined
				if (
					typeof candidate?.showSoundboardSoundPickerActionSheet ===
						'function' ||
					typeof candidate?.openSoundboardSoundPickerActionSheet === 'function'
				) {
					cachedSoundboardPicker = candidate
					return candidate
				}
			} catch {}
		}
	}

	return undefined
}

function showErrorToast(message: string): void {
	try {
		ToastActionCreators.open(`youbar-voice-${Date.now()}`, { text: message })
	} catch {}
}

export function readVoiceState(): VoiceStateSnapshot {
	try {
		const selStore = Stores?.SelectedChannelStore as unknown as
			| SelectedChannelStoreLike
			| undefined
		const rtcStore = Stores?.RTCConnectionStore as unknown as
			| RTCConnectionStoreLike
			| undefined
		const mediaStore = Stores?.MediaEngineStore as unknown as
			| MediaEngineStoreLike
			| undefined
		const chStore = Stores?.ChannelStore as unknown as
			| ChannelStoreLike
			| undefined

		const channelId =
			selStore?.getVoiceChannelId?.() ?? rtcStore?.getChannelId?.() ?? null
		const channel = channelId ? chStore?.getChannel?.(channelId) : undefined

		return {
			channelId,
			guildId: channel?.guild_id,
			muted: Boolean(mediaStore?.isSelfMute?.()),
			deafened: Boolean(mediaStore?.isSelfDeaf?.()),
		}
	} catch {
		return {
			channelId: null,
			guildId: undefined,
			muted: false,
			deafened: false,
		}
	}
}

export function useVoiceState(): VoiceStateSnapshot {
	const [state, setState] = useState<VoiceStateSnapshot>(readVoiceState)

	useEffect(() => {
		const stores = [
			Stores?.SelectedChannelStore,
			Stores?.RTCConnectionStore,
			Stores?.MediaEngineStore,
			Stores?.VoiceStateStore,
		] as unknown as Array<FluxStoreLike | undefined>

		const sync = () => {
			const next = readVoiceState()
			setState(prev =>
				prev.channelId === next.channelId &&
				prev.guildId === next.guildId &&
				prev.muted === next.muted &&
				prev.deafened === next.deafened
					? prev
					: next,
			)
		}

		sync()
		for (const store of stores) {
			store?.addChangeListener?.(sync)
		}

		return () => {
			for (const store of stores) {
				store?.removeChangeListener?.(sync)
			}
		}
	}, [])

	return state
}

export function toggleSelfMute(): void {
	try {
		const mod = getAudioActions()
		if (typeof mod?.toggleSelfMute === 'function') {
			mod.toggleSelfMute()
			return
		}
		Dispatcher.dispatch({
			type: 'AUDIO_TOGGLE_SELF_MUTE',
			context: 'default',
			syncRemote: true,
			playSoundEffect: true,
		})
	} catch (err) {
		const msg = err instanceof Error ? err.message : String(err)
		showErrorToast(`Couldn't toggle mute: ${msg}`)
	}
}

export function toggleSelfDeaf(): void {
	try {
		const mod = getAudioActions()
		if (typeof mod?.toggleSelfDeaf === 'function') {
			mod.toggleSelfDeaf()
			return
		}
		Dispatcher.dispatch({
			type: 'AUDIO_TOGGLE_SELF_DEAF',
			context: 'default',
			syncRemote: true,
			playSoundEffect: true,
		})
	} catch (err) {
		const msg = err instanceof Error ? err.message : String(err)
		showErrorToast(`Couldn't toggle deafen: ${msg}`)
	}
}

export function disconnectVoice(): void {
	try {
		const [mod] = lookupModule(
			withProps<VoiceChannelActions>('selectVoiceChannel'),
		)
		if (typeof mod?.disconnect === 'function') {
			mod.disconnect()
			return
		}
		if (typeof mod?.selectVoiceChannel === 'function') {
			mod.selectVoiceChannel(null)
			return
		}
		showErrorToast("Couldn't disconnect from voice.")
	} catch (err) {
		const msg = err instanceof Error ? err.message : String(err)
		showErrorToast(`Couldn't disconnect: ${msg}`)
	}
}

export function openSoundboardSheet(channelId: string, guildId?: string): void {
	try {
		const chStore = Stores?.ChannelStore as unknown as
			| ChannelStoreLike
			| undefined
		const channel = chStore?.getChannel?.(channelId)
		const picker = getSoundboardPicker()
		const openFn =
			picker?.showSoundboardSoundPickerActionSheet ??
			picker?.openSoundboardSoundPickerActionSheet

		if (typeof openFn === 'function') {
			openFn({ channel, channelId, guildId })
			return
		}
	} catch (err) {
		const msg = err instanceof Error ? err.message : String(err)
		showErrorToast(`Couldn't open soundboard: ${msg}`)
		return
	}

	showErrorToast("Soundboard isn't available in this call.")
}
