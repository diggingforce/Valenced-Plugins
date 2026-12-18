import {
	AlertActionCreators,
	ToastActionCreators,
} from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { Stores } from '@valenced/discord/flux'
import { lookupModule } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import {
	createPacingTracker,
	estimateDurationText,
	isDeletableOwnMessage,
	nextDeleteDelay,
	normalizeSettings,
} from './pacing'
import type { JsonStorage } from '@valenced/json-storage'
import type { DiscordMessageLike, PurgeProgress, Settings } from './types'

const { AlertActionButton, AlertModal } = Design

const CONFIRM_ALERT_KEY = 'hxraira-purge-confirm'

interface RestApiLike {
	get?: (opts: {
		url: string
		query?: Record<string, string | number>
	}) => Promise<{ body?: unknown }>
	del?: (opts: { url: string }) => Promise<{ status?: number }>
	getAPIBaseURL?: () => string
}

interface MessageDeleteActions {
	deleteMessage?: (
		channelId: string,
		messageId: string,
	) => Promise<unknown> | unknown
	sendMessage?: unknown
}

interface MessageCollectionLike {
	toArray?: () => DiscordMessageLike[]
	_array?: DiscordMessageLike[]
}

interface MessageStoreLike {
	getMessages?: (channelId: string) => MessageCollectionLike | undefined
}

interface UserStoreLike {
	getCurrentUser?: () => { id?: string } | undefined
}

interface HttpErrorLike {
	status?: number
	body?: { retry_after?: number; code?: number; message?: string }
	headers?: Record<string, string>
}

const idleProgress: PurgeProgress = {
	active: false,
	channelId: '',
	deleted: 0,
	total: 0,
	inCooldown: false,
	canceled: false,
}

let currentProgress: PurgeProgress = { ...idleProgress }
let wakeActiveSleep: (() => void) | undefined
const listeners = new Set<(p: PurgeProgress) => void>()

function emitProgress(next: PurgeProgress): void {
	currentProgress = next
	for (const fn of listeners) {
		try {
			fn(currentProgress)
		} catch {}
	}
}

export function getPurgeProgress(): PurgeProgress {
	return currentProgress
}

export function subscribePurgeProgress(
	fn: (p: PurgeProgress) => void,
): () => void {
	listeners.add(fn)
	return () => {
		listeners.delete(fn)
	}
}

function showToast(text: string): void {
	try {
		ToastActionCreators.open(`hxraira-purge-${Date.now()}`, { text })
	} catch {}
}

function sleepCancellable(ms: number): Promise<void> {
	if (ms <= 0 || currentProgress.canceled) return Promise.resolve()
	return new Promise(resolve => {
		let done = false
		const finish = () => {
			if (done) return
			done = true
			wakeActiveSleep = undefined
			resolve()
		}
		const timer = setTimeout(finish, ms)
		wakeActiveSleep = () => {
			clearTimeout(timer)
			finish()
		}
	})
}

export function stopActivePurge(silent = false): boolean {
	if (!currentProgress.active) {
		if (!silent) showToast('No purge is currently running.')
		return false
	}
	emitProgress({ ...currentProgress, canceled: true })
	wakeActiveSleep?.()
	if (!silent) showToast('Stopping purge...')
	return true
}

function getRestApi(): RestApiLike | undefined {
	try {
		const [mod] = lookupModule(withProps<RestApiLike>('getAPIBaseURL', 'del'))
		return mod
	} catch {
		return undefined
	}
}

function getDeleteFallback(): MessageDeleteActions | undefined {
	try {
		const [mod] = lookupModule(
			withProps<MessageDeleteActions>('deleteMessage', 'sendMessage'),
		)
		return mod
	} catch {
		return undefined
	}
}

function compareSnowflakeDesc(a: string, b: string): number {
	try {
		const diff = BigInt(b) - BigInt(a)
		return diff > 0n ? 1 : diff < 0n ? -1 : 0
	} catch {
		return b.localeCompare(a)
	}
}

async function collectOwnMessages(
	channelId: string,
	currentUserId: string,
	targetCount: number,
	maxScanPages: number,
): Promise<DiscordMessageLike[]> {
	const seen = new Set<string>()
	const own: DiscordMessageLike[] = []
	let oldestSeenId: string | undefined

	const recordBatch = (batch: DiscordMessageLike[]) => {
		for (const msg of batch) {
			if (!msg?.id || seen.has(msg.id)) continue
			seen.add(msg.id)
			if (!oldestSeenId || compareSnowflakeDesc(oldestSeenId, msg.id) < 0) {
				oldestSeenId = msg.id
			}
			if (isDeletableOwnMessage(msg, currentUserId)) {
				own.push(msg)
			}
		}
	}

	const rest = getRestApi()
	if (rest?.get) {
		// Fetch live server messages so deleted entries kept by Message Logger are never picked up
		let pages = 0
		while (
			own.length < targetCount &&
			pages < maxScanPages &&
			!currentProgress.canceled
		) {
			pages++
			try {
				const query: Record<string, string | number> = { limit: 50 }
				if (oldestSeenId) query.before = oldestSeenId
				const res = await rest.get({
					url: `/channels/${channelId}/messages`,
					query,
				})
				const fetched = Array.isArray(res?.body)
					? (res.body as DiscordMessageLike[])
					: []
				if (fetched.length === 0) break

				const prevOldest: string | undefined = oldestSeenId
				recordBatch(fetched)
				if (
					own.length >= targetCount ||
					fetched.length < 50 ||
					oldestSeenId === prevOldest
				) {
					break
				}

				await sleepCancellable(800)
			} catch (err) {
				const httpErr = err as HttpErrorLike | undefined
				if (httpErr?.status === 429) {
					const waitSec = parseRetryAfterSeconds(httpErr)
					await sleepCancellable(waitSec * 1000 + 1000)
				} else {
					break
				}
			}
		}

		own.sort((a, b) => compareSnowflakeDesc(a.id, b.id))
		return own.slice(0, targetCount)
	}

	const msgStore = Stores?.MessageStore as unknown as
		| MessageStoreLike
		| undefined
	const cached = msgStore?.getMessages?.(channelId)
	const initialList = cached?.toArray?.() ?? cached?._array ?? []
	recordBatch(initialList)
	own.sort((a, b) => compareSnowflakeDesc(a.id, b.id))
	return own.slice(0, targetCount)
}

function parseRetryAfterSeconds(err: HttpErrorLike | undefined): number {
	const fromBody = err?.body?.retry_after
	if (
		typeof fromBody === 'number' &&
		Number.isFinite(fromBody) &&
		fromBody > 0
	) {
		return fromBody
	}
	const fromHeader = Number.parseFloat(err?.headers?.['retry-after'] ?? '')
	if (Number.isFinite(fromHeader) && fromHeader > 0) {
		return fromHeader
	}
	return 5
}

async function deleteOneMessage(
	rest: RestApiLike | undefined,
	fallback: MessageDeleteActions | undefined,
	channelId: string,
	messageId: string,
): Promise<'ok' | 'skip' | 'rate_limit' | 'error'> {
	try {
		if (rest?.del) {
			await rest.del({ url: `/channels/${channelId}/messages/${messageId}` })
			return 'ok'
		}
		if (fallback?.deleteMessage) {
			await fallback.deleteMessage(channelId, messageId)
			return 'ok'
		}
		return 'error'
	} catch (err) {
		const httpErr = err as HttpErrorLike | undefined
		if (httpErr?.status === 404 || httpErr?.status === 403) {
			return 'skip'
		}
		if (httpErr?.status === 429) {
			const waitMs =
				parseRetryAfterSeconds(httpErr) * 1000 +
				Math.round(1000 + Math.random() * 1000)
			showToast(
				`Rate limited by Discord, waiting ${Math.ceil(waitMs / 1000)}s...`,
			)
			await sleepCancellable(waitMs)
			return 'rate_limit'
		}
		return 'error'
	}
}

async function executePurge(
	channelId: string,
	targets: DiscordMessageLike[],
	settings: Settings,
): Promise<void> {
	const rest = getRestApi()
	const fallback = getDeleteFallback()
	const tracker = createPacingTracker(targets.length, settings.cooldownEvery)

	emitProgress({
		active: true,
		channelId,
		deleted: 0,
		total: targets.length,
		inCooldown: false,
		canceled: false,
	})

	showToast(
		`Purging ${targets.length} message${targets.length === 1 ? '' : 's'}...`,
	)

	let deleted = 0
	let consecutiveErrors = 0

	try {
		for (let i = 0; i < targets.length; i++) {
			if (currentProgress.canceled) break
			const msg = targets[i]

			let outcome = await deleteOneMessage(rest, fallback, channelId, msg.id)
			if (outcome === 'rate_limit' && !currentProgress.canceled) {
				outcome = await deleteOneMessage(rest, fallback, channelId, msg.id)
			}

			if (outcome === 'ok') {
				deleted++
				consecutiveErrors = 0
			} else if (outcome === 'skip') {
				consecutiveErrors = 0
			} else {
				consecutiveErrors++
				if (consecutiveErrors >= 3) {
					showToast(
						`Purge stopped after repeated errors (${deleted}/${targets.length} deleted).`,
					)
					return
				}
			}

			const hasMore = i < targets.length - 1 && !currentProgress.canceled
			if (hasMore) {
				const step = nextDeleteDelay(tracker)
				if (step.enteredCooldown) {
					showToast('Cooldown active: slowing deletes to 3-5s for 2 minutes.')
				}
				emitProgress({
					...currentProgress,
					deleted,
					inCooldown: step.inCooldown,
				})
				await sleepCancellable(step.delayMs)
			} else {
				emitProgress({ ...currentProgress, deleted })
			}
		}

		if (currentProgress.canceled) {
			showToast(`Purge stopped (${deleted}/${targets.length} deleted).`)
		} else {
			showToast(`Deleted ${deleted} message${deleted === 1 ? '' : 's'}.`)
		}
	} finally {
		emitProgress({ ...idleProgress })
	}
}

export async function requestPurge(
	channelId: string | undefined,
	rawCount: number,
	storage: JsonStorage<Settings>,
): Promise<void> {
	if (!channelId) {
		showToast('Could not detect the current channel.')
		return
	}
	if (currentProgress.active) {
		showToast('A purge is already running. Use /purge-stop to cancel it.')
		return
	}

	const userStore = Stores?.UserStore as unknown as UserStoreLike | undefined
	const currentUserId = userStore?.getCurrentUser?.()?.id
	if (!currentUserId) {
		showToast('Could not detect your user account.')
		return
	}

	const settings = normalizeSettings(
		storage.cache as Partial<Settings> | undefined,
	)
	const count = Math.floor(rawCount)
	if (!Number.isFinite(count) || count <= 0) {
		showToast('Enter a number of messages greater than 0.')
		return
	}

	const cappedCount = Math.min(count, settings.maxPerRun)
	if (count > settings.maxPerRun) {
		showToast(`Capped purge to your limit of ${settings.maxPerRun} messages.`)
	}

	// Mark active while scanning older pages so two purges cannot overlap
	emitProgress({
		active: true,
		channelId,
		deleted: 0,
		total: cappedCount,
		inCooldown: false,
		canceled: false,
	})

	let targets: DiscordMessageLike[] = []
	try {
		targets = await collectOwnMessages(
			channelId,
			currentUserId,
			cappedCount,
			settings.maxScanPages,
		)
	} catch {
		emitProgress({ ...idleProgress })
		showToast('Failed to scan messages in this channel.')
		return
	}

	if (currentProgress.canceled) {
		emitProgress({ ...idleProgress })
		return
	}

	if (targets.length === 0) {
		emitProgress({ ...idleProgress })
		showToast('No recent messages from you were found here.')
		return
	}

	if (targets.length <= settings.confirmAbove) {
		await executePurge(channelId, targets, settings)
		return
	}

	// Release active lock until user confirms the dialog
	emitProgress({ ...idleProgress })

	const eta = estimateDurationText(targets.length, settings.cooldownEvery)
	const close = () => {
		try {
			AlertActionCreators.dismissAlert(CONFIRM_ALERT_KEY)
		} catch {}
	}

	AlertActionCreators.openAlert(
		CONFIRM_ALERT_KEY,
		<AlertModal
			title={`Purge ${targets.length} Messages?`}
			content={`This deletes your last ${targets.length} messages in this channel (${eta}). You can stop anytime with /purge-stop.`}
			actions={[
				<AlertActionButton
					key="start"
					text="Start Purge"
					variant="destructive"
					onPress={() => {
						close()
						void executePurge(channelId, targets, settings)
					}}
				/>,
				<AlertActionButton
					key="cancel"
					text="Cancel"
					variant="secondary"
					onPress={close}
				/>,
			]}
		/>,
	)
}
