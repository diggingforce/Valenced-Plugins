import { getAssetIdByName } from '@valenced/assets'
import {
	ActionSheetActionCreators,
	ToastActionCreators,
} from '@valenced/discord/actions'
import { Tokens } from '@valenced/discord/common/tokens'
import { Design } from '@valenced/discord/design'
import { Stores } from '@valenced/discord/flux'
import { before } from '@valenced/patcher'
import { cloneElement, createElement, isValidElement } from 'react'
import { Text, View } from 'react-native'
import {
	normalizeSettings,
	rememberPluginMeta,
	togglePinnedId,
	updatePinnedMeta,
} from '../types'
import type { JsonStorage } from '@valenced/json-storage'
import type { PluginApi } from '@valenced/plugins/types'
import type { ComponentType, ReactElement, ReactNode } from 'react'
import type { Settings } from '../types'

const { IconButton } = Design

const SOURCE_SHEET_KEY = 'plugin-options-action-sheet'
const WRAPPED_SHEET_KEY = 'hxraira-plugin-options-action-sheet'
const PIN_ACTION_KEY = 'hxraira-pin-plugin-action'

interface PluginLike {
	manifest?: {
		id?: string
		name?: string
		icon?: string
	}
}

interface PluginActionsProps {
	plugin?: PluginLike
	closeSheet?: () => void
	[key: string]: unknown
}

type AnyFnComponent = (props: Record<string, unknown>) => ReactNode

const sheetWrappers = new WeakMap<AnyFnComponent, AnyFnComponent>()
const optionsWrappers = new WeakMap<AnyFnComponent, AnyFnComponent>()
const actionsWrappers = new WeakMap<AnyFnComponent, AnyFnComponent>()

function resolveMutedTextColor(): string {
	try {
		const themeStore = Stores?.ThemeStore as unknown as
			| { theme?: string }
			| undefined
		const theme = themeStore?.theme ?? 'dark'
		const tokens = Tokens as unknown as {
			default?: {
				colors?: Record<string, unknown>
				internal?: {
					resolveSemanticColor?: (t: string, c: unknown) => string
				}
			}
		}
		const color =
			tokens?.default?.colors?.TEXT_MUTED ??
			tokens?.default?.colors?.TEXT_NORMAL
		const resolved = tokens?.default?.internal?.resolveSemanticColor?.(
			theme,
			color,
		)
		if (typeof resolved === 'string') return resolved
	} catch {}
	return '#b5bac1'
}

function getComponentName(type: unknown): string {
	if (!type) return ''
	if (typeof type === 'function') {
		const fn = type as { name?: string; displayName?: string }
		return fn.displayName || fn.name || ''
	}
	if (typeof type === 'object') {
		const obj = type as {
			displayName?: string
			type?: { name?: string; displayName?: string }
		}
		return obj.displayName || obj.type?.displayName || obj.type?.name || ''
	}
	return ''
}

function findFirstTextElement(
	node: ReactNode,
	depth = 0,
): ReactElement<Record<string, unknown>> | null {
	if (depth > 8 || node == null) return null
	if (Array.isArray(node)) {
		for (const child of node) {
			const found = findFirstTextElement(child, depth + 1)
			if (found) return found
		}
		return null
	}
	if (!isValidElement<Record<string, unknown>>(node)) return null
	if (typeof node.props?.children === 'string') return node
	return findFirstTextElement(node.props?.children as ReactNode, depth + 1)
}

function findFirstIconButton(
	node: ReactNode,
	depth = 0,
): ReactElement<Record<string, unknown>> | null {
	if (depth > 8 || node == null) return null
	if (Array.isArray(node)) {
		for (const child of node) {
			const found = findFirstIconButton(child, depth + 1)
			if (found) return found
		}
		return null
	}
	if (!isValidElement<Record<string, unknown>>(node)) return null
	if (
		node.type === IconButton ||
		getComponentName(node.type) === 'IconButton'
	) {
		return node
	}
	return findFirstIconButton(node.props?.children as ReactNode, depth + 1)
}

function buildPinAction(
	template: ReactNode,
	isPinned: boolean,
	onPress: () => void,
): ReactElement {
	const label = isPinned ? 'Unpin' : 'Pin'
	const pinAsset =
		(isPinned
			? getAssetIdByName('PinUprightSlashIcon')
			: getAssetIdByName('PinIcon')) ?? getAssetIdByName('PinIcon')

	if (isValidElement<Record<string, unknown>>(template)) {
		const tProps = template.props ?? {}
		if (
			typeof tProps.onPress === 'function' &&
			(typeof tProps.label === 'string' || typeof tProps.text === 'string')
		) {
			const overrides: Record<string, unknown> = {
				key: PIN_ACTION_KEY,
				onPress,
				disabled: false,
			}
			if (typeof tProps.label === 'string') overrides.label = label
			if (typeof tProps.text === 'string') overrides.text = label
			if ('icon' in tProps && pinAsset != null) overrides.icon = pinAsset
			if ('variant' in tProps) {
				overrides.variant = isPinned ? 'primary' : 'secondary'
			}
			return cloneElement(template, overrides)
		}
	}

	const sampleIconBtn = findFirstIconButton(template)
	const sampleText = findFirstTextElement(template)

	const iconSize =
		(sampleIconBtn?.props?.size as 'sm' | 'md' | 'lg' | undefined) ?? 'md'
	const iconVariant = isPinned ? 'primary' : 'secondary'

	const labelNode = sampleText ? (
		cloneElement(sampleText, { key: 'label' }, label)
	) : (
		<Text
			style={{
				fontSize: 12,
				marginTop: 6,
				color: resolveMutedTextColor(),
			}}
		>
			{label}
		</Text>
	)

	const containerStyle = isValidElement<Record<string, unknown>>(template)
		? template.props?.style
		: undefined

	return (
		<View
			key={PIN_ACTION_KEY}
			style={
				containerStyle ?? {
					alignItems: 'center',
					gap: 6,
				}
			}
		>
			{pinAsset != null && (
				<IconButton
					size={iconSize}
					variant={iconVariant}
					icon={pinAsset}
					accessibilityLabel={isPinned ? 'Unpin plugin' : 'Pin plugin'}
					onPress={onPress}
				/>
			)}
			{labelNode}
		</View>
	)
}

function injectIntoActionsTree(
	node: ReactNode,
	isPinned: boolean,
	onPress: () => void,
	depth = 0,
): { node: ReactNode; injected: boolean } {
	if (depth > 8 || !isValidElement<{ children?: ReactNode }>(node)) {
		return { node, injected: false }
	}

	const children = node.props?.children
	if (children == null) return { node, injected: false }

	if (Array.isArray(children)) {
		const validIndices: number[] = []
		for (let i = 0; i < children.length; i++) {
			const child = children[i]
			if (isValidElement(child)) {
				if (child.key === PIN_ACTION_KEY) {
					return { node, injected: true }
				}
				validIndices.push(i)
			}
		}

		// PluginActions renders the Stop / Clear Data / Uninstall button row directly.
		if (validIndices.length >= 2) {
			const pinBtn = buildPinAction(
				children[validIndices[0]],
				isPinned,
				onPress,
			)
			const nextChildren = children.slice()
			nextChildren.splice(validIndices[0], 0, pinBtn)
			return {
				node: cloneElement(node, undefined, ...nextChildren),
				injected: true,
			}
		}

		let injected = false
		const nextChildren = children.map(child => {
			if (injected) return child
			const res = injectIntoActionsTree(child, isPinned, onPress, depth + 1)
			if (res.injected) injected = true
			return res.node
		})
		if (injected) {
			return {
				node: cloneElement(node, undefined, ...nextChildren),
				injected: true,
			}
		}
		return { node, injected: false }
	}

	const res = injectIntoActionsTree(children, isPinned, onPress, depth + 1)
	if (res.injected) {
		return {
			node: cloneElement(node, undefined, res.node),
			injected: true,
		}
	}
	return { node, injected: false }
}

function showToast(text: string): void {
	try {
		ToastActionCreators.open(`pin-plugins-${Date.now()}`, { text })
	} catch {}
}

function getActionsWrapper(
	Orig: AnyFnComponent,
	storage: JsonStorage<Settings>,
): AnyFnComponent {
	let Wrapped = actionsWrappers.get(Orig)
	if (Wrapped) return Wrapped

	Wrapped = function PinnedPluginActions(props: PluginActionsProps) {
		const settings = normalizeSettings(
			storage.use() as Partial<Settings> | undefined,
		)
		const tree = Orig(props)
		const plugin = props?.plugin
		const pluginId = plugin?.manifest?.id
		if (!pluginId) return tree

		const pluginName = plugin?.manifest?.name || pluginId
		const pluginIcon = plugin?.manifest?.icon
		rememberPluginMeta(pluginId, pluginName, pluginIcon)
		const isPinned = settings.pinnedIds.includes(pluginId)
		const onToggle = () => {
			const latest = normalizeSettings(
				storage.cache as Partial<Settings> | undefined,
			)
			const nextIds = togglePinnedId(latest.pinnedIds, pluginId)
			const nowPinned = nextIds.includes(pluginId)
			const nextMeta = updatePinnedMeta(
				latest.pinnedMeta,
				pluginId,
				nowPinned,
				{ name: pluginName, icon: pluginIcon },
			)
			void storage.set({ pinnedIds: nextIds, pinnedMeta: nextMeta })
			showToast(nowPinned ? `Pinned ${pluginName}` : `Unpinned ${pluginName}`)
		}

		return injectIntoActionsTree(tree, isPinned, onToggle).node
	}

	actionsWrappers.set(Orig, Wrapped)
	return Wrapped
}

function replaceNamedComponent(
	node: ReactNode,
	targetName: string,
	wrapFn: (orig: AnyFnComponent) => AnyFnComponent,
	depth = 0,
): ReactNode {
	if (depth > 8 || node == null) return node
	if (Array.isArray(node)) {
		return node.map(child =>
			replaceNamedComponent(child, targetName, wrapFn, depth + 1),
		)
	}
	if (!isValidElement<Record<string, unknown>>(node)) return node

	if (
		getComponentName(node.type) === targetName &&
		typeof node.type === 'function'
	) {
		const Wrapped = wrapFn(node.type as AnyFnComponent)
		return createElement(
			Wrapped as unknown as ComponentType<Record<string, unknown>>,
			node.props,
		)
	}

	const children = node.props?.children
	if (children !== undefined) {
		const nextChildren = replaceNamedComponent(
			children as ReactNode,
			targetName,
			wrapFn,
			depth + 1,
		)
		if (nextChildren !== children) {
			return cloneElement(node, undefined, nextChildren)
		}
	}
	return node
}

function getOptionsWrapper(
	Orig: AnyFnComponent,
	storage: JsonStorage<Settings>,
): AnyFnComponent {
	let Wrapped = optionsWrappers.get(Orig)
	if (Wrapped) return Wrapped

	Wrapped = function PinnedPluginOptions(props: Record<string, unknown>) {
		const tree = Orig(props)
		return replaceNamedComponent(tree, 'PluginActions', origActions =>
			getActionsWrapper(origActions, storage),
		)
	}

	optionsWrappers.set(Orig, Wrapped)
	return Wrapped
}

function getSheetWrapper(
	Orig: AnyFnComponent,
	storage: JsonStorage<Settings>,
): AnyFnComponent {
	let Wrapped = sheetWrappers.get(Orig)
	if (Wrapped) return Wrapped

	Wrapped = function PinnedPluginOptionsSheet(props: Record<string, unknown>) {
		const tree = Orig(props)
		return replaceNamedComponent(tree, 'PluginOptions', origOptions =>
			getOptionsWrapper(origOptions, storage),
		)
	}

	sheetWrappers.set(Orig, Wrapped)
	return Wrapped
}

export function patchOptionsSheet(
	cleanup: PluginApi<{ jsonStorage: Settings }>['cleanup'],
	storage: JsonStorage<Settings>,
): void {
	cleanup(
		before(ActionSheetActionCreators, 'openLazy', args => {
			const [sheetPromise, key, rawProps, stacking] = args
			if (key !== SOURCE_SHEET_KEY) return args

			const wrappedPromise = Promise.resolve(sheetPromise).then(instance => {
				if (!instance || typeof instance !== 'object') return instance
				const target = instance as { default?: unknown }
				if (typeof target.default !== 'function') return instance
				return {
					default: getSheetWrapper(target.default as AnyFnComponent, storage),
				}
			})

			const nextProps =
				rawProps && typeof rawProps === 'object'
					? Object.assign({}, rawProps, { sheetKey: WRAPPED_SHEET_KEY })
					: { sheetKey: WRAPPED_SHEET_KEY }

			return [wrappedPromise, WRAPPED_SHEET_KEY, nextProps, stacking]
		}),
	)
}
