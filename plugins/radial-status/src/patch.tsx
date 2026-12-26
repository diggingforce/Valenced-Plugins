import { getAssetIdByName } from '@valenced/assets'
import { Tokens } from '@valenced/discord/common/tokens'
import { Design } from '@valenced/discord/design'
import { getModules } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { instead } from '@valenced/patcher'
import { cloneElement, isValidElement } from 'react'
import { Image, StyleSheet, View } from 'react-native'
import { getStatusColor } from './colors'
import { normalizeSettings } from './types'
import type { JsonStorage } from '@valenced/json-storage'
import type { PluginApi } from '@valenced/plugins/types'
import type { ReactElement, ReactNode } from 'react'
import type { Settings } from './types'

interface AvatarProps {
	size?: string
	status?: string
	streaming?: boolean
	isMobileOnline?: boolean
	isVROnline?: boolean
	typing?: boolean
	autoStatusCutout?: boolean
	style?: unknown
	[key: string]: unknown
}

interface AvatarModule {
	default?:
		| ((props: AvatarProps) => ReactNode)
		| { type?: (props: AvatarProps) => ReactNode }
	AvatarSizes?: Record<string, string>
	getStatusSize?: (size: string) => number
}

interface CutoutModule {
	AVATAR_SIZE_MAP?: Record<string, number>
	CutoutDirection?: unknown
	CutoutType?: unknown
}

const DEFAULT_SIZE_MAP: Record<string, number> = {
	xsmall10: 10,
	size16: 16,
	xxsmall: 18,
	xsmall20: 20,
	tabs22: 22,
	xsmall: 24,
	small: 30,
	refreshMedium32: 32,
	normal: 40,
	large48: 48,
	large: 50,
	youBar60: 60,
	xlarge: 64,
	xlarge72: 72,
	xxlarge: 80,
	profile: 128,
	editAvatarDecoration: 144,
	giftStart: 184,
	giftSuccess: 236,
}

let liveSizeMap: Record<string, number> = DEFAULT_SIZE_MAP

function safeInstead<
	T extends object,
	K extends keyof T,
	Fn extends (...args: never[]) => unknown = T[K] extends (
		...args: infer A
	) => infer R
		? (...args: A) => R
		: (...args: unknown[]) => unknown,
>(
	target: T,
	key: K,
	hook: (this: unknown, args: Parameters<Fn>, orig: Fn) => ReturnType<Fn>,
): () => void {
	try {
		return instead(target as never, key as never, hook as never)
	} catch {
		const orig = target[key] as unknown as Fn
		if (typeof orig !== 'function') return () => {}
		const wrapped = function (this: unknown, ...args: Parameters<Fn>) {
			return hook.call(this, args, orig)
		}
		try {
			Object.defineProperty(target, key, {
				value: wrapped,
				writable: true,
				configurable: true,
				enumerable: true,
			})
		} catch {
			return () => {}
		}
		return () => {
			try {
				if (target[key] === (wrapped as unknown)) {
					Object.defineProperty(target, key, {
						value: orig,
						writable: true,
						configurable: true,
						enumerable: true,
					})
				}
			} catch {}
		}
	}
}

function pickColorToken(keys: string[]): unknown {
	const colors = Tokens?.default?.colors as Record<string, unknown> | undefined
	if (!colors) return undefined
	for (const key of keys) {
		if (colors[key] !== undefined) return colors[key]
	}
	return undefined
}

function buildMobileBadgeStyles() {
	return Design.createStyles({
		badge: {
			position: 'absolute',
			alignItems: 'center',
			justifyContent: 'center',
			backgroundColor: (pickColorToken([
				'BACKGROUND_BASE_LOWEST',
				'BACKGROUND_BASE_LOWER',
				'BACKGROUND_PRIMARY',
			]) ?? '#111214') as string,
		},
	})
}

const fallbackMobileBadgeStyles = StyleSheet.create({
	badge: {
		position: 'absolute',
		alignItems: 'center',
		justifyContent: 'center',
		backgroundColor: '#111214',
	},
})

let cachedBadgeStylesHook: ReturnType<typeof buildMobileBadgeStyles> | null =
	null
let badgeStylesFailed = false

function useMobileBadgeStyles() {
	if (!cachedBadgeStylesHook && !badgeStylesFailed) {
		try {
			cachedBadgeStylesHook = buildMobileBadgeStyles()
		} catch {
			badgeStylesFailed = true
		}
	}
	return cachedBadgeStylesHook
		? cachedBadgeStylesHook()
		: fallbackMobileBadgeStyles
}

export function getRingMetrics(
	avatarPx: number,
	settings: Settings,
): { thickness: number; gap: number; outset: number; ringSize: number } {
	const thickness =
		avatarPx >= 60
			? settings.ringThickness + 1
			: avatarPx <= 22
				? Math.max(1.5, settings.ringThickness - 0.5)
				: settings.ringThickness
	const gap =
		avatarPx >= 60
			? settings.ringGap + 1
			: avatarPx <= 22
				? Math.min(settings.ringGap, 1)
				: settings.ringGap
	const outset = gap + thickness
	const ringSize = avatarPx + outset * 2
	return { thickness, gap, outset, ringSize }
}

interface RadialStatusRingProps {
	storage: JsonStorage<Settings>
	avatarPx: number
	status: string | undefined
	streaming: boolean
}

function RadialStatusRing({
	storage,
	avatarPx,
	status,
	streaming,
}: RadialStatusRingProps) {
	const settings = normalizeSettings(
		storage.use() as Partial<Settings> | undefined,
	)

	const color = getStatusColor(
		status,
		streaming,
		settings.showOffline,
		settings.colorPreset,
	)
	if (!color) return null

	const { thickness, outset, ringSize } = getRingMetrics(avatarPx, settings)

	return (
		<View
			pointerEvents="none"
			style={{
				position: 'absolute',
				top: -outset,
				left: -outset,
				width: ringSize,
				height: ringSize,
				borderRadius: ringSize / 2,
				borderWidth: thickness,
				borderColor: color,
			}}
		/>
	)
}

interface RadialMobileBadgeProps {
	storage: JsonStorage<Settings>
	avatarPx: number
	status: string | undefined
	streaming: boolean
	isMobileOnline: boolean
	typing: boolean
}

function RadialMobileBadge({
	storage,
	avatarPx,
	status,
	streaming,
	isMobileOnline,
	typing,
}: RadialMobileBadgeProps) {
	const settings = normalizeSettings(
		storage.use() as Partial<Settings> | undefined,
	)
	const badgeStyles = useMobileBadgeStyles()

	if (
		!settings.showMobileIcon ||
		!isMobileOnline ||
		status !== 'online' ||
		streaming ||
		typing ||
		avatarPx < 28
	) {
		return null
	}

	const color = getStatusColor(
		status,
		streaming,
		settings.showOffline,
		settings.colorPreset,
	)
	if (!color) return null

	const mobileAsset =
		getAssetIdByName('MobilePhoneIcon') ?? getAssetIdByName('PhoneIcon') ?? null
	if (mobileAsset == null) return null

	const { outset } = getRingMetrics(avatarPx, settings)
	const badgeW = avatarPx >= 60 ? 18 : 13
	const badgeH = avatarPx >= 60 ? 22 : 16
	const iconSize = avatarPx >= 60 ? 15 : 11

	return (
		<View
			pointerEvents="none"
			style={[
				badgeStyles.badge,
				{
					right: -Math.max(1, outset - 1),
					bottom: -Math.max(1, outset - 1),
					width: badgeW,
					height: badgeH,
					borderRadius: 4,
				},
			]}
		>
			<Image
				source={mobileAsset}
				style={{
					width: iconSize,
					height: iconSize,
					tintColor: color,
				}}
			/>
		</View>
	)
}

function resolveAvatarPx(size: string | undefined): number {
	if (size && typeof liveSizeMap[size] === 'number') {
		return liveSizeMap[size]
	}
	if (size && typeof DEFAULT_SIZE_MAP[size] === 'number') {
		return DEFAULT_SIZE_MAP[size]
	}
	return 40
}

export function patchRadialStatus(
	cleanup: PluginApi<{ jsonStorage: Settings }>['cleanup'],
	storage: JsonStorage<Settings>,
): void {
	cleanup(
		getModules(
			withProps<CutoutModule>(
				'AVATAR_SIZE_MAP',
				'CutoutDirection',
				'CutoutType',
			),
			mod => {
				if (mod?.AVATAR_SIZE_MAP) {
					liveSizeMap = mod.AVATAR_SIZE_MAP
				}
			},
		),
	)

	let patchedAvatar = false

	const wrapAvatar = (
		args: [AvatarProps | undefined],
		orig: (props: AvatarProps) => ReactNode,
		thisArg: unknown,
	): ReactNode => {
		const props = args[0]
		if (!props || (!props.status && !props.streaming)) {
			return Reflect.apply(orig, thisArg, args)
		}

		const rawStatus = props.status
		const rawStreaming = Boolean(props.streaming)
		const rawMobile = Boolean(props.isMobileOnline)
		const rawTyping = Boolean(props.typing)
		const avatarPx = resolveAvatarPx(props.size)

		const nextProps: AvatarProps = Object.assign({}, props)
		if (!rawTyping) {
			nextProps.status = undefined
			nextProps.streaming = false
			nextProps.autoStatusCutout = false
		}

		const res = Reflect.apply(orig, thisArg, [nextProps])
		if (!isValidElement<{ children?: ReactNode }>(res)) {
			return res
		}

		const ring = (
			<RadialStatusRing
				key="hxraira-radial-status-ring"
				storage={storage}
				avatarPx={avatarPx}
				status={rawStatus}
				streaming={rawStreaming}
			/>
		)

		const mobileBadge = rawMobile ? (
			<RadialMobileBadge
				key="hxraira-radial-status-mobile"
				storage={storage}
				avatarPx={avatarPx}
				status={rawStatus}
				streaming={rawStreaming}
				isMobileOnline={rawMobile}
				typing={rawTyping}
			/>
		) : null

		const prevChildren = res.props?.children
		if (Array.isArray(prevChildren)) {
			return cloneElement(
				res as ReactElement<{ children?: ReactNode }>,
				undefined,
				ring,
				...prevChildren,
				mobileBadge,
			)
		}

		return cloneElement(
			res as ReactElement<{ children?: ReactNode }>,
			undefined,
			ring,
			prevChildren,
			mobileBadge,
		)
	}

	cleanup(
		getModules(
			withProps<AvatarModule>('AvatarSizes', 'getStatusSize'),
			mod => {
				const ns = mod as unknown as AvatarModule | undefined
				if (patchedAvatar || !ns) return
				const def = ns.default
				if (typeof def === 'function') {
					patchedAvatar = true
					cleanup(
						safeInstead(
							ns as { default: (props: AvatarProps) => ReactNode },
							'default',
							function (args, orig) {
								return wrapAvatar(args, orig, this)
							},
						),
					)
				} else if (
					def &&
					typeof def === 'object' &&
					typeof def.type === 'function'
				) {
					patchedAvatar = true
					cleanup(
						safeInstead(
							def as { type: (props: AvatarProps) => ReactNode },
							'type',
							function (args, orig) {
								return wrapAvatar(args, orig, this)
							},
						),
					)
				}
			},
			{ returnNamespace: true },
		),
	)
}
