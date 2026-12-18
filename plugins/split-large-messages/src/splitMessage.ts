import type { PartNumberStyle } from './types'

export interface SplitOptions {
	maxLength: number
	smartSplit: boolean
	preserveCodeblocks: boolean
	partNumbers: PartNumberStyle
}

interface FenceState {
	fence: string
	header: string
}

const FENCE_LINE_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/

function clampSurrogateBoundary(text: string, index: number): number {
	if (index <= 0 || index >= text.length) return index
	const prev = text.charCodeAt(index - 1)
	const curr = text.charCodeAt(index)
	// Don't split UTF-16 surrogate pairs
	if (prev >= 0xd800 && prev <= 0xdbff && curr >= 0xdc00 && curr <= 0xdfff) {
		return index - 1
	}
	return index
}

function updateFenceState(
	text: string,
	initial: FenceState | null,
): FenceState | null {
	let state = initial
	const lines = text.split('\n')
	for (const line of lines) {
		const match = FENCE_LINE_RE.exec(line)
		if (!match) continue
		const marker = match[1]
		const info = match[2].trim()
		if (!state) {
			state = {
				fence: marker,
				header: `${marker}${info}`,
			}
		} else if (
			marker[0] === state.fence[0] &&
			marker.length >= state.fence.length &&
			info.length === 0
		) {
			state = null
		}
	}
	return state
}

function findSplitIndex(
	remaining: string,
	budget: number,
	smartSplit: boolean,
): number {
	if (remaining.length <= budget) return remaining.length

	const hardLimit = Math.max(1, clampSurrogateBoundary(remaining, budget))
	if (!smartSplit) return hardLimit

	const window = remaining.slice(0, hardLimit)
	const minPreferred = Math.floor(hardLimit * 0.4)

	const paraIdx = window.lastIndexOf('\n\n')
	if (paraIdx >= minPreferred) return paraIdx + 2

	const nlIdx = window.lastIndexOf('\n')
	if (nlIdx >= minPreferred) return nlIdx + 1

	for (const sep of ['. ', '! ', '? ']) {
		const sentIdx = window.lastIndexOf(sep)
		if (sentIdx >= minPreferred) return sentIdx + sep.length
	}

	const spaceIdx = window.lastIndexOf(' ')
	if (spaceIdx >= minPreferred) return spaceIdx + 1

	return hardLimit
}

function formatPartLabel(
	index: number,
	total: number,
	style: PartNumberStyle,
): string {
	if (style === 'header') return `(${index}/${total}) `
	if (style === 'footer') return `\n*(${index}/${total})*`
	return ''
}

function splitRaw(
	content: string,
	maxLength: number,
	smartSplit: boolean,
	preserveCodeblocks: boolean,
	reservedPerChunk: number,
): string[] {
	const chunks: string[] = []
	let remaining = content
	let openFence: FenceState | null = null

	while (remaining.length > 0) {
		const reopenPrefix =
			preserveCodeblocks && openFence ? `${openFence.header}\n` : ''
		const closingReserve = preserveCodeblocks
			? Math.max(openFence ? openFence.fence.length + 1 : 0, 4)
			: 0

		const baseBudget = maxLength - reservedPerChunk - reopenPrefix.length
		if (baseBudget <= 0) {
			const fallbackLen = Math.max(
				1,
				clampSurrogateBoundary(remaining, maxLength),
			)
			chunks.push(remaining.slice(0, fallbackLen))
			remaining = remaining.slice(fallbackLen)
			continue
		}

		if (remaining.length <= baseBudget) {
			const finalChunk = `${reopenPrefix}${remaining}`.trimEnd()
			if (finalChunk.length > 0) chunks.push(finalChunk)
			break
		}

		const candidateBudget = Math.max(1, baseBudget - closingReserve)
		let splitAt = findSplitIndex(remaining, candidateBudget, smartSplit)
		let piece = remaining.slice(0, splitAt)

		const nextFence: FenceState | null = preserveCodeblocks
			? updateFenceState(piece, openFence)
			: null

		let chunkText = `${reopenPrefix}${piece}`
		if (preserveCodeblocks && nextFence) {
			const needsNewline = !chunkText.endsWith('\n')
			const closing = `${needsNewline ? '\n' : ''}${nextFence.fence}`
			if (chunkText.length + closing.length > maxLength - reservedPerChunk) {
				const trimBy =
					chunkText.length + closing.length - (maxLength - reservedPerChunk)
				splitAt = Math.max(
					1,
					clampSurrogateBoundary(remaining, splitAt - trimBy),
				)
				piece = remaining.slice(0, splitAt)
				chunkText = `${reopenPrefix}${piece}`
			}
			const finalFence = updateFenceState(piece, openFence)
			if (finalFence) {
				const sep = chunkText.endsWith('\n') ? '' : '\n'
				chunkText = `${chunkText}${sep}${finalFence.fence}`
			}
			openFence = finalFence
		} else {
			openFence = nextFence
		}

		const trimmedChunk = openFence ? chunkText : chunkText.trimEnd()
		if (trimmedChunk.length > 0) {
			chunks.push(trimmedChunk)
		}

		remaining = remaining.slice(splitAt)
		if (!openFence) {
			remaining = remaining.replace(/^[ \t]+/, '')
			if (remaining.startsWith('\n')) {
				remaining = remaining.replace(/^\n+/, '')
			}
		}
	}

	return chunks
}

export function splitMessage(content: string, options: SplitOptions): string[] {
	const maxLength = Math.max(50, Math.floor(options.maxLength))
	if (content.length <= maxLength) return [content]

	let reserved = 0
	if (options.partNumbers === 'header') reserved = 10
	else if (options.partNumbers === 'footer') reserved = 12

	let chunks = splitRaw(
		content,
		maxLength,
		options.smartSplit,
		options.preserveCodeblocks,
		reserved,
	)

	if (options.partNumbers === 'none' || chunks.length <= 1) {
		return chunks
	}

	const maxLabelLen = formatPartLabel(
		chunks.length,
		chunks.length,
		options.partNumbers,
	).length
	if (maxLabelLen > reserved) {
		chunks = splitRaw(
			content,
			maxLength,
			options.smartSplit,
			options.preserveCodeblocks,
			maxLabelLen,
		)
	}

	const total = chunks.length
	return chunks.map((chunk, i) => {
		const label = formatPartLabel(i + 1, total, options.partNumbers)
		return options.partNumbers === 'header'
			? `${label}${chunk}`
			: `${chunk}${label}`
	})
}
