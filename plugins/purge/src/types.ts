export interface Settings {
	maxPerRun: number
	confirmAbove: number
	cooldownEvery: number
	maxScanPages: number
	allowPrefixTrigger: boolean
	prefix: string
}

export const DefaultSettings: Settings = {
	maxPerRun: 100,
	confirmAbove: 10,
	cooldownEvery: 100,
	maxScanPages: 10,
	allowPrefixTrigger: false,
	prefix: '.',
}

export const MAX_PER_RUN_STEPS = [10, 25, 50, 100, 150, 200, 250] as const
export const CONFIRM_STEPS = [0, 5, 10, 25] as const
export const COOLDOWN_EVERY_STEPS = [25, 50, 100] as const
export const SCAN_PAGE_STEPS = [5, 10, 15, 20] as const

export interface DiscordMessageLike {
	id: string
	type?: number
	content?: string
	author?: { id?: string }
}

export interface PurgeProgress {
	active: boolean
	channelId: string
	deleted: number
	total: number
	inCooldown: boolean
	canceled: boolean
}
