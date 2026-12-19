import { unzlibSync, zlibSync } from 'fflate'

export interface RgbaImage {
	width: number
	height: number
	data: Uint8Array
}

const PNG_SIG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
const BASE64_CHARS =
	'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

let crcTable: Uint32Array | null = null

function getCrcTable(): Uint32Array {
	if (crcTable) return crcTable
	const table = new Uint32Array(256)
	for (let n = 0; n < 256; n++) {
		let c = n
		for (let k = 0; k < 8; k++) {
			c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
		}
		table[n] = c >>> 0
	}
	crcTable = table
	return table
}

function crc32(bytes: Uint8Array, start: number, length: number): number {
	const table = getCrcTable()
	let c = 0xffffffff
	const end = start + length
	for (let i = start; i < end; i++) {
		c = table[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
	}
	return (c ^ 0xffffffff) >>> 0
}

function readU32(bytes: Uint8Array, offset: number): number {
	return (
		((bytes[offset] << 24) |
			(bytes[offset + 1] << 16) |
			(bytes[offset + 2] << 8) |
			bytes[offset + 3]) >>>
		0
	)
}

function writeU32(bytes: Uint8Array, offset: number, val: number): void {
	bytes[offset] = (val >>> 24) & 0xff
	bytes[offset + 1] = (val >>> 16) & 0xff
	bytes[offset + 2] = (val >>> 8) & 0xff
	bytes[offset + 3] = val & 0xff
}

function paethPredictor(a: number, b: number, c: number): number {
	const p = a + b - c
	const pa = Math.abs(p - a)
	const pb = Math.abs(p - b)
	const pc = Math.abs(p - c)
	if (pa <= pb && pa <= pc) return a
	if (pb <= pc) return b
	return c
}

export function decodePng(bytes: Uint8Array): RgbaImage {
	if (bytes.length < 33) {
		throw new Error('Invalid PNG data')
	}
	for (let i = 0; i < 8; i++) {
		if (bytes[i] !== PNG_SIG[i]) {
			throw new Error('Not a PNG image')
		}
	}

	let width = 0
	let height = 0
	let bitDepth = 0
	let colorType = 0
	let interlace = 0
	let palette: Uint8Array | null = null
	let trns: Uint8Array | null = null
	const idatChunks: Uint8Array[] = []
	let totalIdat = 0

	let offset = 8
	while (offset + 12 <= bytes.length) {
		const length = readU32(bytes, offset)
		const type =
			String.fromCharCode(bytes[offset + 4]) +
			String.fromCharCode(bytes[offset + 5]) +
			String.fromCharCode(bytes[offset + 6]) +
			String.fromCharCode(bytes[offset + 7])
		const dataStart = offset + 8
		const dataEnd = dataStart + length
		if (dataEnd + 4 > bytes.length) break

		if (type === 'IHDR') {
			width = readU32(bytes, dataStart)
			height = readU32(bytes, dataStart + 4)
			bitDepth = bytes[dataStart + 8]
			colorType = bytes[dataStart + 9]
			interlace = bytes[dataStart + 12]
		} else if (type === 'PLTE') {
			palette = bytes.subarray(dataStart, dataEnd)
		} else if (type === 'tRNS') {
			trns = bytes.subarray(dataStart, dataEnd)
		} else if (type === 'IDAT') {
			idatChunks.push(bytes.subarray(dataStart, dataEnd))
			totalIdat += length
		} else if (type === 'IEND') {
			break
		}

		offset = dataEnd + 4
	}

	if (!width || !height || bitDepth !== 8 || interlace !== 0) {
		throw new Error('Unsupported PNG format')
	}

	const channelsByType: Record<number, number> = {
		0: 1,
		2: 3,
		3: 1,
		4: 2,
		6: 4,
	}
	const bpp = channelsByType[colorType]
	if (!bpp) {
		throw new Error(`Unsupported PNG color type ${colorType}`)
	}

	const compressed = new Uint8Array(totalIdat)
	let pos = 0
	for (const chunk of idatChunks) {
		compressed.set(chunk, pos)
		pos += chunk.length
	}

	const raw = unzlibSync(compressed)
	const stride = width * bpp
	const recon = new Uint8Array(height * stride)

	for (let y = 0; y < height; y++) {
		const filter = raw[y * (stride + 1)]
		const srcRow = y * (stride + 1) + 1
		const dstRow = y * stride
		const prevRow = (y - 1) * stride

		for (let x = 0; x < stride; x++) {
			const xByte = raw[srcRow + x]
			const a = x >= bpp ? recon[dstRow + x - bpp] : 0
			const b = y > 0 ? recon[prevRow + x] : 0
			const c = x >= bpp && y > 0 ? recon[prevRow + x - bpp] : 0

			let val = xByte
			if (filter === 1) val = (xByte + a) & 0xff
			else if (filter === 2) val = (xByte + b) & 0xff
			else if (filter === 3) val = (xByte + ((a + b) >>> 1)) & 0xff
			else if (filter === 4) val = (xByte + paethPredictor(a, b, c)) & 0xff
			recon[dstRow + x] = val
		}
	}

	if (colorType === 6) {
		return { width, height, data: recon }
	}

	const rgba = new Uint8Array(width * height * 4)
	const pixelCount = width * height

	if (colorType === 2) {
		for (let i = 0; i < pixelCount; i++) {
			const s = i * 3
			const d = i * 4
			rgba[d] = recon[s]
			rgba[d + 1] = recon[s + 1]
			rgba[d + 2] = recon[s + 2]
			rgba[d + 3] = 255
		}
	} else if (colorType === 0) {
		for (let i = 0; i < pixelCount; i++) {
			const g = recon[i]
			const d = i * 4
			rgba[d] = g
			rgba[d + 1] = g
			rgba[d + 2] = g
			rgba[d + 3] = 255
		}
	} else if (colorType === 4) {
		for (let i = 0; i < pixelCount; i++) {
			const g = recon[i * 2]
			const d = i * 4
			rgba[d] = g
			rgba[d + 1] = g
			rgba[d + 2] = g
			rgba[d + 3] = recon[i * 2 + 1]
		}
	} else if (colorType === 3 && palette) {
		for (let i = 0; i < pixelCount; i++) {
			const idx = recon[i]
			const d = i * 4
			rgba[d] = palette[idx * 3] ?? 0
			rgba[d + 1] = palette[idx * 3 + 1] ?? 0
			rgba[d + 2] = palette[idx * 3 + 2] ?? 0
			rgba[d + 3] = trns && idx < trns.length ? trns[idx] : 255
		}
	}

	return { width, height, data: rgba }
}

// Premultiplied alpha keeps transparent edges clean.
export function resizeContain(
	src: RgbaImage,
	targetW: number,
	targetH: number,
): RgbaImage {
	const scale = Math.min(targetW / src.width, targetH / src.height)
	const drawW = Math.max(1, Math.round(src.width * scale))
	const drawH = Math.max(1, Math.round(src.height * scale))
	const offsetX = Math.floor((targetW - drawW) / 2)
	const offsetY = Math.floor((targetH - drawH) / 2)

	const out = new Uint8Array(targetW * targetH * 4)
	const srcData = src.data
	const sw = src.width
	const sh = src.height

	for (let y = 0; y < drawH; y++) {
		const gy = ((y + 0.5) * sh) / drawH - 0.5
		const y0 = Math.max(0, Math.min(sh - 1, Math.floor(gy)))
		const y1 = Math.min(sh - 1, y0 + 1)
		const fy = Math.max(0, gy - y0)
		const iy = 1 - fy

		for (let x = 0; x < drawW; x++) {
			const gx = ((x + 0.5) * sw) / drawW - 0.5
			const x0 = Math.max(0, Math.min(sw - 1, Math.floor(gx)))
			const x1 = Math.min(sw - 1, x0 + 1)
			const fx = Math.max(0, gx - x0)
			const ix = 1 - fx

			const w00 = ix * iy
			const w10 = fx * iy
			const w01 = ix * fy
			const w11 = fx * fy

			const i00 = (y0 * sw + x0) * 4
			const i10 = (y0 * sw + x1) * 4
			const i01 = (y1 * sw + x0) * 4
			const i11 = (y1 * sw + x1) * 4

			const a00 = srcData[i00 + 3] / 255
			const a10 = srcData[i10 + 3] / 255
			const a01 = srcData[i01 + 3] / 255
			const a11 = srcData[i11 + 3] / 255

			const alpha = a00 * w00 + a10 * w10 + a01 * w01 + a11 * w11
			if (alpha <= 0.001) continue

			const r =
				(srcData[i00] * a00 * w00 +
					srcData[i10] * a10 * w10 +
					srcData[i01] * a01 * w01 +
					srcData[i11] * a11 * w11) /
				alpha
			const g =
				(srcData[i00 + 1] * a00 * w00 +
					srcData[i10 + 1] * a10 * w10 +
					srcData[i01 + 1] * a01 * w01 +
					srcData[i11 + 1] * a11 * w11) /
				alpha
			const b =
				(srcData[i00 + 2] * a00 * w00 +
					srcData[i10 + 2] * a10 * w10 +
					srcData[i01 + 2] * a01 * w01 +
					srcData[i11 + 2] * a11 * w11) /
				alpha

			const dstIdx = ((y + offsetY) * targetW + (x + offsetX)) * 4
			out[dstIdx] = Math.min(255, Math.max(0, Math.round(r)))
			out[dstIdx + 1] = Math.min(255, Math.max(0, Math.round(g)))
			out[dstIdx + 2] = Math.min(255, Math.max(0, Math.round(b)))
			out[dstIdx + 3] = Math.min(255, Math.max(0, Math.round(alpha * 255)))
		}
	}

	return { width: targetW, height: targetH, data: out }
}

export function compositeOver(
	canvas: RgbaImage,
	layer: RgbaImage,
	left: number,
	top: number,
): void {
	const cw = canvas.width
	const ch = canvas.height
	const lw = layer.width
	const lh = layer.height
	const dst = canvas.data
	const src = layer.data

	for (let y = 0; y < lh; y++) {
		const cy = top + y
		if (cy < 0 || cy >= ch) continue
		for (let x = 0; x < lw; x++) {
			const cx = left + x
			if (cx < 0 || cx >= cw) continue

			const si = (y * lw + x) * 4
			const sa = src[si + 3] / 255
			if (sa <= 0) continue

			const di = (cy * cw + cx) * 4
			const da = dst[di + 3] / 255
			const outA = sa + da * (1 - sa)
			if (outA <= 0) continue

			const invSa = 1 - sa
			dst[di] = Math.round((src[si] * sa + dst[di] * da * invSa) / outA)
			dst[di + 1] = Math.round(
				(src[si + 1] * sa + dst[di + 1] * da * invSa) / outA,
			)
			dst[di + 2] = Math.round(
				(src[si + 2] * sa + dst[di + 2] * da * invSa) / outA,
			)
			dst[di + 3] = Math.round(outA * 255)
		}
	}
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
	const chunk = new Uint8Array(12 + data.length)
	writeU32(chunk, 0, data.length)
	chunk[4] = type.charCodeAt(0)
	chunk[5] = type.charCodeAt(1)
	chunk[6] = type.charCodeAt(2)
	chunk[7] = type.charCodeAt(3)
	chunk.set(data, 8)
	writeU32(chunk, 8 + data.length, crc32(chunk, 4, 4 + data.length))
	return chunk
}

export function encodePng(img: RgbaImage): Uint8Array {
	const { width, height, data } = img
	const stride = width * 4
	const filtered = new Uint8Array(height * (stride + 1))

	for (let y = 0; y < height; y++) {
		const dstRow = y * (stride + 1)
		const srcRow = y * stride
		// Sub filter compresses photo tiles better.
		filtered[dstRow] = 1
		for (let x = 0; x < stride; x++) {
			const left = x >= 4 ? data[srcRow + x - 4] : 0
			filtered[dstRow + 1 + x] = (data[srcRow + x] - left) & 0xff
		}
	}

	const ihdrData = new Uint8Array(13)
	writeU32(ihdrData, 0, width)
	writeU32(ihdrData, 4, height)
	ihdrData[8] = 8
	ihdrData[9] = 6

	const ihdr = makeChunk('IHDR', ihdrData)
	const idat = makeChunk('IDAT', zlibSync(filtered, { level: 6 }))
	const iend = makeChunk('IEND', new Uint8Array(0))

	const out = new Uint8Array(
		PNG_SIG.length + ihdr.length + idat.length + iend.length,
	)
	let offset = 0
	out.set(PNG_SIG, offset)
	offset += PNG_SIG.length
	out.set(ihdr, offset)
	offset += ihdr.length
	out.set(idat, offset)
	offset += idat.length
	out.set(iend, offset)
	return out
}

export function uint8ToBase64(bytes: Uint8Array): string {
	const parts: string[] = []
	const len = bytes.length
	for (let i = 0; i < len; i += 3) {
		const b0 = bytes[i]
		const b1 = i + 1 < len ? bytes[i + 1] : 0
		const b2 = i + 2 < len ? bytes[i + 2] : 0
		const n = (b0 << 16) | (b1 << 8) | b2
		parts.push(
			BASE64_CHARS[(n >>> 18) & 63],
			BASE64_CHARS[(n >>> 12) & 63],
			i + 1 < len ? BASE64_CHARS[(n >>> 6) & 63] : '=',
			i + 2 < len ? BASE64_CHARS[n & 63] : '=',
		)
	}
	return parts.join('')
}
