// Every industry pack the engine knows. Adding an industry means adding a pack here; the engine stays the same.
import { loadListPack } from './load-list.js';
import { inventoryPack } from './inventory.js';

export const PACKS = [loadListPack, inventoryPack];
export const packById = (id) => PACKS.find((p) => p.id === id) || PACKS[0];
