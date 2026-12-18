export type PartNumberStyle = 'none' | 'header' | 'footer'

export interface Settings {
	enabled: boolean
	useCustomLimit: boolean
	customLimit: number
	smartSplit: boolean
	preserveCodeblocks: boolean
	delayMs: number
	maxChunks: number
	partNumbers: PartNumberStyle
	showToast: boolean
}

export const DefaultSettings: Settings = {
	enabled: true,
	useCustomLimit: false,
	customLimit: 2000,
	smartSplit: true,
	preserveCodeblocks: true,
	delayMs: 500,
	maxChunks: 10,
	partNumbers: 'none',
	showToast: true,
}

export const CHUNK_LIMIT_STEPS = [
	500, 1000, 1500, 1800, 1900, 2000, 3000, 4000,
] as const

export const DELAY_STEPS = [250, 500, 750, 1000, 1500, 2000] as const

export const MAX_CHUNK_STEPS = [2, 3, 5, 8, 10, 15, 20] as const
