import { patchProfileMutuals } from './patches/profileMutuals'

export default plugin({
	start({ cleanup }) {
		patchProfileMutuals(cleanup)
	},
})
