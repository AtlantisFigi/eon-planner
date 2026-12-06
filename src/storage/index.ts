export type { StorageProvider } from './StorageProvider';
export { LocalStorageProvider, STORAGE_KEYS } from './LocalStorageProvider';
export {
  DEFAULT_CATEGORIES,
  DEFAULT_PREFERENCES,
  createDefaultPlannerData,
} from './defaults';

import { LocalStorageProvider } from './LocalStorageProvider';

export const localStorageProvider = new LocalStorageProvider();
