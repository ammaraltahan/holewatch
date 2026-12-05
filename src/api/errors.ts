import type { SerializedError } from '@reduxjs/toolkit';
import type { FetchBaseQueryError } from '@reduxjs/toolkit/query/react';
import type { ApiErrorDto } from '../servers/pihole/dtos';

function isFetchBaseQueryError(error: unknown): error is FetchBaseQueryError {
  return typeof error === 'object' && error !== null && 'status' in error;
}

function isApiErrorDto(data: unknown): data is ApiErrorDto {
  return (
    typeof data === 'object' &&
    data !== null &&
    'error' in data &&
    typeof (data as ApiErrorDto).error?.message === 'string'
  );
}

/**
 * Turns any RTK Query error (from a hook's `error` or a rejected `unwrap()`)
 * into a message fit to show the user.
 */
export function getErrorMessage(error: unknown, fallback = 'Something went wrong.'): string {
  if (isFetchBaseQueryError(error)) {
    switch (error.status) {
      case 'FETCH_ERROR':
        return 'Cannot reach the server. Check the address and that your phone is on the same network.';
      case 'TIMEOUT_ERROR':
        return 'The server did not respond in time.';
      case 'PARSING_ERROR':
        return 'Unexpected response. Check the server type and address (Pi-hole v6 or AdGuard Home).';
      case 'CUSTOM_ERROR':
        return error.error;
      case 401:
      case 403:
        return 'The server rejected the username or password.';
      case 404:
        return 'API not found. Check the server type and address (HoleWatch needs Pi-hole v6 or AdGuard Home).';
      default:
        if (isApiErrorDto(error.data)) {
          const { message, hint } = error.data.error;
          return hint ? `${message} (${hint})` : message;
        }
        // AdGuard Home answers errors in plain text.
        if (typeof error.data === 'string' && error.data.trim()) return error.data.trim();
        return `The server returned HTTP ${error.status}.`;
    }
  }
  const serialized = error as SerializedError | undefined;
  return serialized?.message ?? fallback;
}
