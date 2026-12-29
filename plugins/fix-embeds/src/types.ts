export type PlatformKey =
	'twitter' | 'instagram' | 'tiktok' | 'reddit' | 'bluesky' | 'threads'

export interface PlatformConfig {
	enabled: boolean
	domain: string
}

export interface Settings {
	rewriteOnEdit: boolean
	stripTracking: boolean
	platforms: Record<PlatformKey, PlatformConfig>
}

export interface PlatformMeta {
	key: PlatformKey
	label: string
	presets: readonly string[]
}

export const PLATFORMS: readonly PlatformMeta[] = [
	{
		key: 'twitter',
		label: 'X / Twitter',
		presets: ['fxtwitter.com', 'vxtwitter.com', 'fixupx.com'],
	},
	{
		key: 'instagram',
		label: 'Instagram',
		presets: [
			'kkinstagram.com',
			'vxinstagram.com',
			'ddinstagram.com',
			'uuinstagram.com',
			'oginstagram.com',
		],
	},
	{
		key: 'tiktok',
		label: 'TikTok',
		presets: ['vxtiktok.com', 'tnktok.com', 'tfxktok.com'],
	},
	{
		key: 'reddit',
		label: 'Reddit',
		presets: ['rxddit.com', 'vxreddit.com'],
	},
	{
		key: 'bluesky',
		label: 'Bluesky',
		presets: ['fxbsky.app', 'bsyy.app', 'vxbsky.app'],
	},
	{
		key: 'threads',
		label: 'Threads',
		presets: ['fixthreads.net', 'vxthreads.net'],
	},
] as const

export const DefaultSettings: Settings = {
	rewriteOnEdit: true,
	stripTracking: true,
	platforms: {
		twitter: { enabled: true, domain: 'fxtwitter.com' },
		instagram: { enabled: true, domain: 'kkinstagram.com' },
		tiktok: { enabled: true, domain: 'vxtiktok.com' },
		reddit: { enabled: true, domain: 'rxddit.com' },
		bluesky: { enabled: true, domain: 'fxbsky.app' },
		threads: { enabled: true, domain: 'fixthreads.net' },
	},
}
