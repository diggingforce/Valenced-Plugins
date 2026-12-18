export interface Settings {
	pinnedIds: string[]
	showPinnedBadge: boolean
}

export const DefaultSettings: Settings = {
	pinnedIds: [],
	showPinnedBadge: true,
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
	return {
		pinnedIds,
		showPinnedBadge: raw?.showPinnedBadge ?? DefaultSettings.showPinnedBadge,
	}
}

export function togglePinnedId(pinnedIds: string[], id: string): string[] {
	if (pinnedIds.includes(id)) {
		return pinnedIds.filter(item => item !== id)
	}
	return [...pinnedIds, id]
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
