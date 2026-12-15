/**
 * In-memory Bearer session token storage.
 * Kept strictly in JavaScript memory (never written to localStorage/sessionStorage).
 */

let inMemoryAuthToken: string | null = null;

export const setInMemoryAuthToken = (token: string | null): void => {
  inMemoryAuthToken = token && token.trim() ? token.trim() : null;
};

export const getInMemoryAuthToken = (): string | null => {
  return inMemoryAuthToken;
};

export const clearInMemoryAuthToken = (): void => {
  inMemoryAuthToken = null;
};
