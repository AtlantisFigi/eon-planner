export type { StorageProvider } from './StorageProvider';
export { LocalStorageProvider, STORAGE_KEYS } from './LocalStorageProvider';
export { FirebaseStorageProvider } from './FirebaseStorageProvider';
export { DEFAULT_PREFERENCES, createDefaultPlannerData } from './defaults';

import { LocalStorageProvider } from './LocalStorageProvider';

export const localStorageProvider = new LocalStorageProvider();
