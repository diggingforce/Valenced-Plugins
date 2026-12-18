import { DefaultSettings } from './types'
import type { PlatformKey, Settings } from './types'

interface HostRule {
	platform: PlatformKey
	hosts: readonly string[]
	pathPattern: RegExp
}

const HOST_RULES: readonly HostRule[] = [
	{
		platform: 'twitter',
		hosts: [
			'twitter.com',
			'www.twitter.com',
			'mobile.twitter.com',
			'x.com',
			'www.x.com',
			'mobile.x.com',
		],
		pathPattern: /^\/[^/]+\/status\/\d+/i,
	},
	{
		platform: 'instagram',
		hosts: ['instagram.com', 'www.instagram.com', 'm.instagram.com'],
		pathPattern: /^\/(p|reel|reels|tv|stories)\/[^/]+/i,
	},
	{
		platform: 'tiktok',
		hosts: [
			'tiktok.com',
			'www.tiktok.com',
			'm.tiktok.com',
			'vm.tiktok.com',
			'vt.tiktok.com',
		],
		pathPattern: /^\/.+/i,
	},
	{
		platform: 'reddit',
		hosts: [
			'reddit.com',
			'www.reddit.com',
			'old.reddit.com',
			'np.reddit.com',
			'm.reddit.com',
		],
		pathPattern: /^\/((r|u|user)\/[^/]+\/(comments|s)\/|comments\/)/i,
	},
	{
		platform: 'bluesky',
		hosts: ['bsky.app', 'www.bsky.app'],
		pathPattern: /^\/profile\/[^/]+\/post\/[^/]+/i,
	},
	{
		platform: 'threads',
		hosts: ['threads.net', 'www.threads.net', 'threads.com', 'www.threads.com'],
		pathPattern: /^\/@[^/]+\/post\/[^/]+/i,
	},
]

const TRACKING_KEYS = new Set([
	's',
	't',
	'si',
	'igsh',
	'igshid',
	'is_from_webapp',
	'sender_device',
	'sender_web_id',
	'_r',
	'_t',
	'share_id',
	'fbclid',
	'ref',
	'ref_src',
	'ref_url',
	'utm_source',
	'utm_medium',
	'utm_campaign',
	'utm_term',
	'utm_content',
])

const CODE_SEGMENT_RE = /(```[\s\S]*?```|`[^`\n]+`)/g
const URL_RE = /https?:\/\/[^\s<>()]+/gi

function mergeSettings(raw: Partial<Settings> | undefined): Settings {
	return {
		enabled: raw?.enabled ?? DefaultSettings.enabled,
		rewriteOnEdit: raw?.rewriteOnEdit ?? DefaultSettings.rewriteOnEdit,
		stripTracking: raw?.stripTracking ?? DefaultSettings.stripTracking,
		platforms: {
			twitter: {
				...DefaultSettings.platforms.twitter,
				...raw?.platforms?.twitter,
			},
			instagram: {
				...DefaultSettings.platforms.instagram,
				...raw?.platforms?.instagram,
			},
			tiktok: {
				...DefaultSettings.platforms.tiktok,
				...raw?.platforms?.tiktok,
			},
			reddit: {
				...DefaultSettings.platforms.reddit,
				...raw?.platforms?.reddit,
			},
			bluesky: {
				...DefaultSettings.platforms.bluesky,
				...raw?.platforms?.bluesky,
			},
			threads: {
				...DefaultSettings.platforms.threads,
				...raw?.platforms?.threads,
			},
		},
	}
}

function splitTrailingPunctuation(rawUrl: string): [string, string] {
	let url = rawUrl
	let trailing = ''
	while (url.length > 0) {
		const last = url[url.length - 1]
		if (
			last === '.' ||
			last === ',' ||
			last === '!' ||
			last === '?' ||
			last === ';' ||
			last === ':' ||
			last === ']' ||
			last === '|'
		) {
			trailing = last + trailing
			url = url.slice(0, -1)
		} else {
			break
		}
	}
	return [url, trailing]
}

function cleanQuery(search: string): string {
	if (!search || search === '?') return ''
	const kept: string[] = []
	for (const part of search.slice(1).split('&')) {
		if (!part) continue
		const eq = part.indexOf('=')
		const key = (eq === -1 ? part : part.slice(0, eq)).toLowerCase()
		if (!TRACKING_KEYS.has(key) && !key.startsWith('utm_')) {
			kept.push(part)
		}
	}
	return kept.length > 0 ? `?${kept.join('&')}` : ''
}

function parseUrlParts(rawUrl: string): {
	protocol: string
	host: string
	pathname: string
	search: string
	hash: string
} | null {
	const match = /^(https?:)\/\/([^/?#]+)([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(rawUrl)
	if (!match) return null
	return {
		protocol: match[1].toLowerCase(),
		host: match[2].toLowerCase(),
		pathname: match[3] || '/',
		search: match[4] || '',
		hash: match[5] || '',
	}
}

function rewriteSingleUrl(rawUrl: string, settings: Settings): string {
	const [clean, trailing] = splitTrailingPunctuation(rawUrl)
	const parsed = parseUrlParts(clean)
	if (!parsed) return rawUrl

	for (const rule of HOST_RULES) {
		if (!rule.hosts.includes(parsed.host)) continue
		const cfg = settings.platforms[rule.platform]
		if (!cfg?.enabled) return rawUrl
		if (!rule.pathPattern.test(parsed.pathname)) return rawUrl

		const targetDomain = cfg.domain
			.trim()
			.replace(/^https?:\/\//i, '')
			.replace(/\/+$/, '')
		if (!targetDomain) return rawUrl

		// Keep vm./vt. subdomain prefix for TikTok short links
		const prefix =
			rule.platform === 'tiktok' &&
			(parsed.host.startsWith('vm.') || parsed.host.startsWith('vt.'))
				? parsed.host.slice(0, 3)
				: ''

		const search = settings.stripTracking
			? cleanQuery(parsed.search)
			: parsed.search

		return `${parsed.protocol}//${prefix}${targetDomain}${parsed.pathname}${search}${parsed.hash}${trailing}`
	}

	return rawUrl
}

function rewriteSegment(text: string, settings: Settings): string {
	return text.replace(URL_RE, (match, offset: number, full: string) => {
		// Respect <url> embed suppression
		const before = offset > 0 ? full[offset - 1] : ''
		const after = full[offset + match.length] ?? ''
		if (before === '<' && after === '>') return match

		return rewriteSingleUrl(match, settings)
	})
}

export function rewriteLinks(
	content: string,
	rawSettings?: Partial<Settings>,
): string {
	const settings = mergeSettings(rawSettings)
	if (!settings.enabled || !content.includes('http')) return content

	const segments = content.split(CODE_SEGMENT_RE)
	let changed = false
	const result = segments.map((segment, index) => {
		if (index % 2 === 1) return segment
		const next = rewriteSegment(segment, settings)
		if (next !== segment) changed = true
		return next
	})

	return changed ? result.join('') : content
}
