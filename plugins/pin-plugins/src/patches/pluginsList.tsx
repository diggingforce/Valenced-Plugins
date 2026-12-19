import { getAssetIdByName } from '@valenced/assets'
import { Tokens } from '@valenced/discord/common/tokens'
import { Stores } from '@valenced/discord/flux'
import { FlashList } from '@valenced/externals/shopify'
import { instead } from '@valenced/patcher'
import { Image, View } from 'react-native'
import { normalizeSettings, rememberPluginMeta } from '../types'
import type { PluginApi } from '@valenced/plugins/types'
import type { ReactNode } from 'react'
import type { Settings } from '../types'

interface ExtractedPlugin {
	id: string
	name: string
	icon?: string
}

function extractInstalledPlugin(item: unknown): ExtractedPlugin | null {
	if (Array.isArray(item)) {
		for (const part of item) {
			const found = extractInstalledPlugin(part)
			if (found) return found
		}
		return null
	}
	if (!item || typeof item !== 'object') return null

	const rec = item as {
		manifest?: { id?: unknown; name?: unknown; icon?: unknown }
		lifecycles?: unknown
		SettingsComponent?: unknown
		startedLate?: unknown
		errors?: unknown
		disable?: unknown
		plugin?: unknown
		item?: unknown
		versions?: unknown
		channels?: unknown
		repository?: unknown
	}

	// Skip Browse Plugins repository listings.
	if ('versions' in rec || 'channels' in rec || 'repository' in rec) {
		return null
	}

	if (
		typeof rec.manifest?.id === 'string' &&
		('lifecycles' in rec ||
			'errors' in rec ||
			'startedLate' in rec ||
			'SettingsComponent' in rec ||
			'disable' in rec)
	) {
		const id = rec.manifest.id
		const name =
			typeof rec.manifest.name === 'string' && rec.manifest.name
				? rec.manifest.name
				: id
		const icon =
			typeof rec.manifest.icon === 'string' ? rec.manifest.icon : undefined
		rememberPluginMeta(id, name, icon)
		return { id, name, icon }
	}

	if (rec.plugin) return extractInstalledPlugin(rec.plugin)
	if (rec.item) return extractInstalledPlugin(rec.item)
	return null
}

function reorderData(data: unknown[], pinnedIds: string[]): unknown[] {
	if (pinnedIds.length === 0 || data.length < 2) return data

	const rank = new Map<string, number>()
	for (let i = 0; i < pinnedIds.length; i++) {
		rank.set(pinnedIds[i], i)
	}

	const pinned: Array<{ item: unknown; order: number }> = []
	const rest: unknown[] = []

	for (const item of data) {
		const info = extractInstalledPlugin(item)
		const order = info ? rank.get(info.id) : undefined
		if (order !== undefined) {
			pinned.push({ item, order })
		} else {
			rest.push(item)
		}
	}

	if (pinned.length === 0) return data
	pinned.sort((a, b) => a.order - b.order)

	const next: unknown[] = []
	for (const entry of pinned) next.push(entry.item)
	for (const item of rest) next.push(item)
	return next
}

function resolvePinTint(): string {
	try {
		const themeStore = Stores?.ThemeStore as unknown as
			| { theme?: string }
			| undefined
		const theme = themeStore?.theme ?? 'dark'
		const tokens = Tokens as unknown as {
			default?: {
				colors?: Record<string, unknown>
				internal?: {
					resolveSemanticColor?: (t: string, c: unknown) => string
				}
			}
		}
		const color =
			tokens?.default?.colors?.TEXT_BRAND ??
			tokens?.default?.colors?.TEXT_NORMAL
		const resolved = tokens?.default?.internal?.resolveSemanticColor?.(
			theme,
			color,
		)
		if (typeof resolved === 'string') return resolved
	} catch {}
	return '#7983f5'
}

function wrapWithPinBadge(card: ReactNode): ReactNode {
	const pinAsset = getAssetIdByName('PinIcon')
	if (pinAsset == null) return card

	return (
		<View style={{ position: 'relative' }}>
			{card}
			<View
				pointerEvents="none"
				style={{
					position: 'absolute',
					top: 6,
					left: 6,
				}}
			>
				<Image
					source={pinAsset}
					style={{
						width: 12,
						height: 12,
						tintColor: resolvePinTint(),
					}}
				/>
			</View>
		</View>
	)
}

export function patchPluginsList(
	api: PluginApi<{ jsonStorage: Settings }>,
): void {
	const fl = FlashList?.FlashList as unknown as
		| {
				render?: (props: Record<string, unknown>, ref: unknown) => ReactNode
				type?: {
					render?: (props: Record<string, unknown>, ref: unknown) => ReactNode
				}
		  }
		| undefined

	const target =
		typeof fl?.type?.render === 'function'
			? fl.type
			: typeof fl?.render === 'function'
				? fl
				: undefined
	if (!target || typeof target.render !== 'function') return

	const storage = api.jsonStorage

	const refreshList = () => {
		try {
			const unclaim = api.pluginSettings?.claimPlugins(() => false)
			unclaim?.()
		} catch {}
	}

	api.cleanup(
		instead(
			target as {
				render: (props: Record<string, unknown>, ref: unknown) => ReactNode
			},
			'render',
			function (args, orig) {
				const props = args[0]
				if (!props || !Array.isArray(props.data)) {
					return Reflect.apply(orig, this, args)
				}

				const data = props.data as unknown[]
				const isPluginList = data.some(
					item => extractInstalledPlugin(item) !== null,
				)
				if (!isPluginList) {
					return Reflect.apply(orig, this, args)
				}

				const settings = normalizeSettings(
					storage.cache as Partial<Settings> | undefined,
				)
				const nextData = reorderData(data, settings.pinnedIds)
				const pinnedSet = new Set(settings.pinnedIds)
				const origRenderItem = props.renderItem as
					| ((info: { item: unknown; index: number }) => ReactNode)
					| undefined

				const nextRenderItem =
					typeof origRenderItem === 'function'
						? (info: { item: unknown; index: number }) => {
								const card = origRenderItem(info)
								if (!settings.showPinnedBadge) return card
								const plugin = extractInstalledPlugin(info?.item)
								if (!plugin || !pinnedSet.has(plugin.id)) return card
								return wrapWithPinBadge(card)
							}
						: origRenderItem

				const nextExtraData = `${settings.pinnedIds.join(',')}|${settings.showPinnedBadge ? '1' : '0'}|${String(props.extraData ?? '')}`
				const nextProps = Object.assign({}, props, {
					data: nextData,
					renderItem: nextRenderItem,
					extraData: nextExtraData,
				})

				return Reflect.apply(orig, this, [nextProps, args[1]])
			},
		),
		storage.subscribe(refreshList),
		refreshList,
	)

	refreshList()
}
