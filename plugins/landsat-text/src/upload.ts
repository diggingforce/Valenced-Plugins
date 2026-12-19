import { ToastActionCreators } from '@valenced/discord/actions'
import { Stores } from '@valenced/discord/flux'
import { FileModule } from '@valenced/discord/native'
import { lookupModule } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { uint8ToBase64 } from './png'
import { parseInputText, renderLandsatPng } from './renderer'
import { MAX_LENGTH, MIN_LENGTH } from './types'

interface RestMetaModule {
	getAPIBaseURL?: () => string
}

interface AuthStoreLike {
	getToken?: () => string | undefined
}

let inFlight = false

export function showToast(
	text: string,
	variant?: 'critical' | 'success',
): void {
	try {
		ToastActionCreators.open(`landsat-text-${Date.now()}`, {
			text,
			...(variant ? { variant } : {}),
		})
	} catch {}
}

function getApiBase(): string {
	try {
		const [mod] = lookupModule(withProps<RestMetaModule>('getAPIBaseURL'))
		let base = mod?.getAPIBaseURL?.()
		if (typeof base === 'string') {
			if (base.startsWith('//')) base = `https:${base}`
			if (base.startsWith('http') && base.includes('/api/')) return base
		}
	} catch {}
	return 'https://discord.com/api/v9'
}

function getAuthToken(): string | undefined {
	try {
		const store = Stores?.AuthenticationStore as unknown as
			| AuthStoreLike
			| undefined
		return store?.getToken?.()
	} catch {
		return undefined
	}
}

async function uploadPng(
	channelId: string,
	png: Uint8Array,
	filename: string,
): Promise<void> {
	const authToken = getAuthToken()
	if (!authToken) {
		throw new Error("Couldn't read your auth token.")
	}

	const base64 = uint8ToBase64(png)
	const tempPath = `landsat-text/${Date.now()}-${Math.random().toString(16).slice(2)}.png`

	const filePath = await FileModule.writeFile(
		'cache',
		tempPath,
		base64,
		'base64',
	)
	const uri = String(filePath).startsWith('file://')
		? String(filePath)
		: `file://${filePath}`

	const form = new FormData()
	form.append(
		'payload_json',
		JSON.stringify({
			content: '',
			channel_id: channelId,
			type: 0,
			attachments: [{ id: '0', filename }],
			nonce: Date.now().toString(),
		}),
	)
	form.append('files[0]', {
		uri,
		type: 'image/png',
		name: filename,
	} as unknown as Blob)

	try {
		const response = await fetch(
			`${getApiBase()}/channels/${channelId}/messages`,
			{
				method: 'POST',
				headers: { Authorization: authToken },
				body: form,
			},
		)
		if (!response.ok) {
			throw new Error(`Upload failed (${response.status}).`)
		}
	} finally {
		setTimeout(() => {
			try {
				void FileModule.removeFile('cache', tempPath)
			} catch {}
		}, 5000)
	}
}

export async function runLandsatCommand(
	channelId: string | undefined,
	rawText: string,
	randomize = false,
): Promise<void> {
	if (!channelId) {
		showToast('Open a channel before running /landsat.')
		return
	}

	if (inFlight) {
		showToast('Already rendering one, give it a second.')
		return
	}

	const { letterCount } = parseInputText(rawText)

	if (letterCount < MIN_LENGTH) {
		showToast('Enter at least 1 letter (A-Z).')
		return
	}
	if (letterCount > MAX_LENGTH) {
		showToast(`Max is ${MAX_LENGTH} letters.`)
		return
	}

	inFlight = true
	showToast('Rendering...')

	try {
		const { png, slug } = await renderLandsatPng(rawText, randomize)
		await uploadPng(channelId, png, `landsat-${slug}.png`)
	} catch (err) {
		const msg = err instanceof Error ? err.message : String(err)
		showToast(`Landsat failed: ${msg}`, 'critical')
	} finally {
		inFlight = false
	}
}
