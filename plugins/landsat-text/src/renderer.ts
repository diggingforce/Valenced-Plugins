import { pickLetterUrl } from './letters'
import { compositeOver, decodePng, encodePng, resizeContain } from './png'
import type { RgbaImage } from './png'

const CHAR_WIDTH = 64
const CHAR_HEIGHT = 150
const LETTER_GAP = 6
const SPACE_GAP = 28
const PADDING = 6
const MAX_CACHE_ENTRIES = 72

const tileCache = new Map<string, RgbaImage>()

export function clearTileCache(): number {
	const count = tileCache.size
	tileCache.clear()
	return count
}

async function fetchLetterTile(url: string): Promise<RgbaImage | null> {
	const cached = tileCache.get(url)
	if (cached) return cached

	const res = await fetch(url)
	if (!res.ok) {
		throw new Error(`NASA CDN returned ${res.status}`)
	}

	const buf = await res.arrayBuffer()
	const decoded = decodePng(new Uint8Array(buf))
	const resized = resizeContain(decoded, CHAR_WIDTH, CHAR_HEIGHT)

	if (tileCache.size >= MAX_CACHE_ENTRIES) {
		const firstKey = tileCache.keys().next().value
		if (firstKey) tileCache.delete(firstKey)
	}
	tileCache.set(url, resized)
	return resized
}

export interface ParsedTokens {
	tokens: string[]
	letterCount: number
	slug: string
}

export function parseInputText(raw: string): ParsedTokens {
	const upper = (raw || '').toUpperCase().trim()
	const tokens: string[] = []
	let letterCount = 0
	let lastWasSpace = true

	for (let i = 0; i < upper.length; i++) {
		const ch = upper[i]
		if (ch >= 'A' && ch <= 'Z') {
			tokens.push(ch)
			letterCount++
			lastWasSpace = false
		} else if (/\s/.test(ch) && !lastWasSpace) {
			tokens.push(' ')
			lastWasSpace = true
		}
	}

	if (tokens.length > 0 && tokens[tokens.length - 1] === ' ') {
		tokens.pop()
	}

	const slug = tokens
		.map(t => (t === ' ' ? '-' : t.toLowerCase()))
		.join('')
		.slice(0, 32)

	return { tokens, letterCount, slug: slug || 'text' }
}

export async function renderLandsatPng(
	rawText: string,
	randomize: boolean,
): Promise<{ png: Uint8Array; slug: string }> {
	const { tokens, letterCount, slug } = parseInputText(rawText)
	if (letterCount === 0) {
		throw new Error('Enter at least 1 letter (A-Z).')
	}

	const step = CHAR_WIDTH + LETTER_GAP
	const placements: Array<{ url: string; left: number }> = []
	let cursorX = PADDING
	let letterIndex = 0
	let maxRight = PADDING

	for (const token of tokens) {
		if (token === ' ') {
			cursorX += SPACE_GAP
			continue
		}
		const url = pickLetterUrl(token, `${rawText}${letterIndex}`, randomize)
		if (url) {
			placements.push({ url, left: cursorX })
			const right = cursorX + CHAR_WIDTH
			if (right > maxRight) maxRight = right
			cursorX += step
			letterIndex++
		}
	}

	if (placements.length === 0) {
		throw new Error('No valid letters found.')
	}

	const uniqueUrls = Array.from(new Set(placements.map(p => p.url)))
	const fetchedTiles = new Map<string, RgbaImage>()

	await Promise.all(
		uniqueUrls.map(async url => {
			const tile = await fetchLetterTile(url)
			if (tile) fetchedTiles.set(url, tile)
		}),
	)

	const canvasWidth = maxRight + PADDING
	const canvas: RgbaImage = {
		width: canvasWidth,
		height: CHAR_HEIGHT,
		data: new Uint8Array(canvasWidth * CHAR_HEIGHT * 4),
	}

	for (const item of placements) {
		const tile = fetchedTiles.get(item.url)
		if (tile) {
			compositeOver(canvas, tile, item.left, 0)
		}
	}

	return { png: encodePng(canvas), slug }
}
