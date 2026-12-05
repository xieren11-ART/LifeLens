import { useStored } from './library'

export const archiveDefaults = { school: 'NUS', degree: '硕士', start: '', budget: '', room: '', habits: '' }
export const useArchive = () => useStored('archive', archiveDefaults)
