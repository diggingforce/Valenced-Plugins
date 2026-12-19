export interface PinnedMeta {
	name: string
	icon?: string
}

export interface Settings {
	pinnedIds: string[]
	pinnedMeta: Record<string, PinnedMeta>
	showPinnedBadge: boolean
}

export const DefaultSettings: Settings = {
	pinnedIds: [],
	pinnedMeta: {},
	showPinnedBadge: true,
}

const knownPlugins = new Map<string, PinnedMeta>()

export function rememberPluginMeta(
	id: string,
	name?: string,
	icon?: string,
): void {
	if (!id) return
	const existing = knownPlugins.get(id)
	knownPlugins.set(id, {
		name: name || existing?.name || id,
		icon: icon ?? existing?.icon,
	})
}

export function getPluginMeta(
	id: string,
	storedMeta: Record<string, PinnedMeta>,
): PinnedMeta {
	const live = knownPlugins.get(id)
	const saved = storedMeta[id]
	return {
		name: live?.name || saved?.name || id,
		icon: live?.icon ?? saved?.icon,
	}
}

export function normalizeSettings(
	raw: Partial<Settings> | undefined,
): Settings {
	const list = Array.isArray(raw?.pinnedIds)
		? raw.pinnedIds.filter((id): id is string => typeof id === 'string')
		: DefaultSettings.pinnedIds
	const seen = new Set<string>()
	const pinnedIds: string[] = []
	for (const id of list) {
		if (!seen.has(id)) {
			seen.add(id)
			pinnedIds.push(id)
		}
	}

	const pinnedMeta: Record<string, PinnedMeta> = {}
	if (raw?.pinnedMeta && typeof raw.pinnedMeta === 'object') {
		for (const [id, entry] of Object.entries(raw.pinnedMeta)) {
			if (
				entry &&
				typeof entry === 'object' &&
				typeof entry.name === 'string'
			) {
				pinnedMeta[id] = {
					name: entry.name,
					icon: typeof entry.icon === 'string' ? entry.icon : undefined,
				}
			}
		}
	}

	return {
		pinnedIds,
		pinnedMeta,
		showPinnedBadge: raw?.showPinnedBadge ?? DefaultSettings.showPinnedBadge,
	}
}

export function togglePinnedId(pinnedIds: string[], id: string): string[] {
	if (pinnedIds.includes(id)) {
		return pinnedIds.filter(item => item !== id)
	}
	return [...pinnedIds, id]
}

export function updatePinnedMeta(
	current: Record<string, PinnedMeta>,
	id: string,
	pinned: boolean,
	meta?: PinnedMeta,
): Record<string, PinnedMeta> {
	const next: Record<string, PinnedMeta> = {}
	for (const [key, val] of Object.entries(current)) {
		if (key !== id) next[key] = val
	}
	if (pinned && meta) {
		next[id] = meta
	}
	return next
}

export function movePinnedId(
	pinnedIds: string[],
	id: string,
	delta: -1 | 1,
): string[] {
	const index = pinnedIds.indexOf(id)
	if (index < 0) return pinnedIds
	const nextIndex = index + delta
	if (nextIndex < 0 || nextIndex >= pinnedIds.length) return pinnedIds
	const copy = pinnedIds.slice()
	const tmp = copy[index]
	copy[index] = copy[nextIndex]
	copy[nextIndex] = tmp
	return copy
}
