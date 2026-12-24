import { ActionSheetActionCreators } from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { getModules } from '@valenced/modules/finders'
import { withName, withProps } from '@valenced/modules/finders/filters'
import { instead } from '@valenced/patcher'
import { cloneElement, isValidElement } from 'react'
import { Pressable, View } from 'react-native'
import {
	MutualGroupsList,
	MutualGroupsOnlySheet,
} from '../components/MutualGroupsList'
import { formatMutualGroupsLabel, getMutualGroupDMs } from '../groups'
import type { PluginApi } from '@valenced/plugins/types'
import type { ReactElement, ReactNode } from 'react'

const { Text } = Design

const MUTUAL_GROUP_DMS_TAB_ID = 'MUTUAL_GROUP_DMS'
const STANDALONE_SHEET_KEY = 'hxraira-mutual-groups-sheet'

interface UserLike {
	id?: string
}

interface MutualsHeaderProps {
	user?: UserLike
	guildId?: string | null
}

interface MutualsSheetProps {
	user?: UserLike
	section?: string
	guildId?: string | null
}

interface SegmentedItem {
	id: string
	label: string
	page?: ReactNode
	count?: number
	icon?: ReactNode
}

interface SegmentedControlArgs {
	items: SegmentedItem[]
	pageWidth: number
	defaultIndex?: number
	[key: string]: unknown
}

interface SegmentedControlModule {
	useSegmentedControlState: (opts: SegmentedControlArgs) => unknown
}

interface DefaultFnModule<A extends unknown[], R> {
	default: (...args: A) => R
}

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

function findFirstOnPress(
	node: ReactNode,
	depth = 0,
): (() => void) | undefined {
	if (depth > 3 || node == null) return undefined
	if (Array.isArray(node)) {
		for (const item of node) {
			const found = findFirstOnPress(item, depth + 1)
			if (found) return found
		}
		return undefined
	}
	if (!isValidElement<{ onPress?: unknown; children?: ReactNode }>(node)) {
		return undefined
	}
	if (typeof node.props?.onPress === 'function') {
		return node.props.onPress as () => void
	}
	return findFirstOnPress(node.props?.children, depth + 1)
}

function hasVisibleChildren(node: ReactNode): boolean {
	if (node == null || typeof node === 'boolean') return false
	if (Array.isArray(node)) return node.some(hasVisibleChildren)
	return true
}

export function patchProfileMutuals(cleanup: PluginApi['cleanup']): void {
	let pendingSelectUserId: string | null = null
	let pendingSelectUntil = 0

	let activeSheetUser: UserLike | null = null
	let activeSheetSelectGroups = false
	let addedGroupsTabInSheet = false

	let patchedShouldShow = false
	cleanup(
		getModules(
			withName('useShouldShowMutualInfo'),
			mod => {
				const ns = mod as unknown as
					| DefaultFnModule<[UserLike | undefined], boolean>
					| undefined
				if (patchedShouldShow || typeof ns?.default !== 'function') return
				patchedShouldShow = true

				cleanup(
					safeInstead(ns, 'default', function (args, orig) {
						const shown = Reflect.apply(orig, this, args)
						if (shown) return true
						const user = args[0]
						return getMutualGroupDMs(user?.id).length > 0
					}),
				)
			},
			{ returnNamespace: true },
		),
	)

	let patchedHeader = false
	cleanup(
		getModules(
			withName('UserProfileMutuals'),
			mod => {
				const ns = mod as unknown as
					| DefaultFnModule<[MutualsHeaderProps | undefined], ReactNode>
					| undefined
				if (patchedHeader || typeof ns?.default !== 'function') return
				patchedHeader = true

				cleanup(
					safeInstead(ns, 'default', function (args, orig) {
						const res = Reflect.apply(orig, this, args)
						const user = args[0]?.user
						const groups = getMutualGroupDMs(user?.id)
						if (groups.length === 0) return res

						const existingOnPress = findFirstOnPress(res)
						const label = formatMutualGroupsLabel(groups.length)

						const handlePress = () => {
							if (existingOnPress && user?.id) {
								pendingSelectUserId = user.id
								pendingSelectUntil = Date.now() + 1200
								existingOnPress()
								return
							}
							try {
								ActionSheetActionCreators.openLazy(
									Promise.resolve({ default: MutualGroupsOnlySheet }),
									STANDALONE_SHEET_KEY,
									{ user },
								)
							} catch {}
						}

						const groupButton = (
							<Pressable
								key="hxraira-mutual-groups-btn"
								accessibilityRole="button"
								onPress={handlePress}
								style={({ pressed }) => ({
									flexDirection: 'row',
									alignItems: 'center',
									opacity: pressed ? 0.6 : 1,
								})}
							>
								<Text variant="body-sm/medium" color="text-default">
									{label}
								</Text>
							</Pressable>
						)

						if (isValidElement<{ children?: ReactNode }>(res)) {
							const prevChildren = res.props?.children
							const list = Array.isArray(prevChildren)
								? [...prevChildren]
								: prevChildren != null
									? [prevChildren]
									: []
							const needsDot = hasVisibleChildren(list)
							if (needsDot) {
								list.push(
									<Text
										key="hxraira-mutual-groups-dot"
										variant="body-sm/medium"
										color="text-default"
									>
										{' ∙ '}
									</Text>,
								)
							}
							list.push(groupButton)
							return cloneElement(
								res as ReactElement<{ children?: ReactNode }>,
								undefined,
								...list,
							)
						}

						return (
							<View
								style={{
									flexDirection: 'row',
									columnGap: 4,
									flexWrap: 'wrap',
								}}
							>
								{groupButton}
							</View>
						)
					}),
				)
			},
			{ returnNamespace: true },
		),
	)

	let patchedSeg = false
	cleanup(
		getModules(
			withProps<SegmentedControlModule>('useSegmentedControlState'),
			mod => {
				if (patchedSeg || typeof mod?.useSegmentedControlState !== 'function') {
					return
				}
				patchedSeg = true

				cleanup(
					safeInstead(mod, 'useSegmentedControlState', function (args, orig) {
						const opts = args[0]
						if (
							!activeSheetUser?.id ||
							!opts ||
							!Array.isArray(opts.items) ||
							opts.items.some(it => it?.id === MUTUAL_GROUP_DMS_TAB_ID)
						) {
							return Reflect.apply(orig, this, args)
						}

						const groups = getMutualGroupDMs(activeSheetUser.id)
						if (groups.length === 0) {
							return Reflect.apply(orig, this, args)
						}

						const nextItems: SegmentedItem[] = [
							...opts.items,
							{
								id: MUTUAL_GROUP_DMS_TAB_ID,
								label: formatMutualGroupsLabel(groups.length),
								page: <MutualGroupsList groups={groups} />,
							},
						]
						addedGroupsTabInSheet = true

						const nextOpts: SegmentedControlArgs = {
							...opts,
							items: nextItems,
							defaultIndex: activeSheetSelectGroups
								? nextItems.length - 1
								: opts.defaultIndex,
						}
						return Reflect.apply(orig, this, [nextOpts])
					}),
				)
			},
		),
	)

	let patchedSheet = false
	cleanup(
		getModules(
			withProps('MutualGuildRow'),
			mod => {
				const ns = mod as unknown as
					| DefaultFnModule<[MutualsSheetProps | undefined], ReactNode>
					| undefined
				if (patchedSheet || typeof ns?.default !== 'function') return
				patchedSheet = true

				cleanup(
					safeInstead(ns, 'default', function (args, orig) {
						const props = args[0]
						const user = props?.user
						const shouldSelectGroups =
							Boolean(user?.id) &&
							user?.id === pendingSelectUserId &&
							Date.now() < pendingSelectUntil

						const prevUser = activeSheetUser
						const prevSelect = activeSheetSelectGroups
						const prevAdded = addedGroupsTabInSheet

						activeSheetUser = user ?? null
						activeSheetSelectGroups = shouldSelectGroups
						addedGroupsTabInSheet = false

						try {
							const res = Reflect.apply(orig, this, args)
							if (
								addedGroupsTabInSheet &&
								isValidElement<{ title?: string }>(res)
							) {
								return cloneElement(res, { title: 'Mutuals' })
							}
							return res
						} finally {
							activeSheetUser = prevUser
							activeSheetSelectGroups = prevSelect
							addedGroupsTabInSheet = prevAdded
						}
					}),
				)
			},
			{ returnNamespace: true },
		),
	)
}
