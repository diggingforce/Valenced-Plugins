import { getModules } from '@valenced/modules/finders'
import {
	createFilterGenerator,
	FilterScopes,
	withProps,
} from '@valenced/modules/finders/filters'
import { instead } from '@valenced/patcher'
import { normalizeSettings } from '../types'
import { useVoiceState } from '../voice'
import type { JsonStorage } from '@valenced/json-storage'
import type { Filter, FilterGenerator } from '@valenced/modules/finders/filters'
import type { PluginApi } from '@valenced/plugins/types'
import type { ReactNode } from 'react'
import type { Settings } from '../types'

type TargetExport =
	| ((...args: unknown[]) => ReactNode)
	| {
			default?: (...args: unknown[]) => ReactNode
			type?: (...args: unknown[]) => ReactNode
	  }

interface DockHeightHooks {
	useVoicePanelDockHeight: (...args: unknown[]) => unknown
	useChatDockHeight: (...args: unknown[]) => unknown
	useChannelDockHeight: (...args: unknown[]) => unknown
}

type WithNamedExport = FilterGenerator<
	(name: string) => Filter<{
		Result: TargetExport
		Scopes: [typeof FilterScopes.Initialized]
	}>
>

const withNamedExport = createFilterGenerator(
	([name], _, exports) => {
		if (
			!exports ||
			(typeof exports !== 'object' && typeof exports !== 'function')
		) {
			return false
		}
		const exp = exports as {
			name?: string
			displayName?: string
			type?: { name?: string; displayName?: string }
			default?: {
				name?: string
				displayName?: string
				type?: { name?: string; displayName?: string }
			}
		}
		return (
			exp.name === name ||
			exp.displayName === name ||
			exp.type?.name === name ||
			exp.type?.displayName === name ||
			exp.default?.name === name ||
			exp.default?.displayName === name ||
			exp.default?.type?.name === name ||
			exp.default?.type?.displayName === name
		)
	},
	([name]) => `youbarVoice.named(${name})`,
	FilterScopes.Initialized,
) as WithNamedExport

export function patchVoiceDock(
	cleanup: PluginApi<{ jsonStorage: Settings }>['cleanup'],
	storage: JsonStorage<Settings>,
): void {
	const patched = new WeakSet<object>()

	cleanup(
		getModules(
			withNamedExport('VoicePanelDockSlot'),
			mod => {
				if (!mod || typeof mod !== 'object') return
				const rec = mod as {
					default?: unknown
					type?: unknown
				}

				let targetObj:
					| Record<string, (...args: unknown[]) => ReactNode>
					| undefined
				let propKey = 'default'

				if (typeof rec.type === 'function') {
					targetObj = rec as Record<string, (...args: unknown[]) => ReactNode>
					propKey = 'type'
				} else if (typeof rec.default === 'function') {
					targetObj = rec as Record<string, (...args: unknown[]) => ReactNode>
					propKey = 'default'
				} else if (
					rec.default &&
					typeof rec.default === 'object' &&
					typeof (rec.default as { type?: unknown }).type === 'function'
				) {
					targetObj = rec.default as Record<
						string,
						(...args: unknown[]) => ReactNode
					>
					propKey = 'type'
				}

				if (!targetObj || patched.has(targetObj)) return
				patched.add(targetObj)

				cleanup(
					instead(targetObj, propKey, function (args, orig) {
						const voice = useVoiceState()
						const settings = normalizeSettings(
							storage.use() as Partial<Settings> | undefined,
						)
						const rendered = Reflect.apply(orig, this, args)
						if (voice.channelId && settings.hideVoiceDock === 'always') {
							return null
						}
						return rendered
					}),
				)
			},
			{ returnNamespace: true },
		),
		getModules(
			withProps<DockHeightHooks>(
				'useVoicePanelDockHeight',
				'useChatDockHeight',
				'useChannelDockHeight',
			),
			mod => {
				if (!mod || patched.has(mod)) return
				patched.add(mod)

				for (const hookName of [
					'useChannelDockHeight',
					'useVoicePanelDockHeight',
					'useChatDockHeight',
				] as const) {
					if (typeof mod[hookName] !== 'function') continue
					cleanup(
						instead(mod, hookName, function (args, orig) {
							const settings = normalizeSettings(
								storage.use() as Partial<Settings> | undefined,
							)
							const height = Reflect.apply(orig, this, args)
							if (
								settings.hideVoiceDock === 'always' &&
								typeof height === 'number'
							) {
								return 0
							}
							return height
						}),
					)
				}
			},
		),
	)
}
