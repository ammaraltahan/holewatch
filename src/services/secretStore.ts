import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

/**
 * Per-profile storage for Pi-hole passwords / API tokens.
 *
 * On iOS and Android the values live in the platform keystore (Keychain /
 * Android Keystore-backed encrypted storage) via expo-secure-store, never in
 * plain AsyncStorage. SecureStore is not available on web, so web falls back
 * to AsyncStorage there.
 */

const useSecureStore = Platform.OS === 'ios' || Platform.OS === 'android';

// SecureStore keys may only contain alphanumerics, ".", "-" and "_".
function keyFor(profileId: string): string {
  return `holewatch_secret_${profileId.replace(/[^A-Za-z0-9._-]/g, '_')}`;
}

export async function getProfileSecret(profileId: string): Promise<string> {
  const key = keyFor(profileId);
  try {
    const value = useSecureStore ? await SecureStore.getItemAsync(key) : await AsyncStorage.getItem(key);
    return value ?? '';
  } catch {
    return '';
  }
}

export async function setProfileSecret(profileId: string, secret: string): Promise<void> {
  if (!secret) {
    await deleteProfileSecret(profileId);
    return;
  }
  const key = keyFor(profileId);
  if (useSecureStore) {
    await SecureStore.setItemAsync(key, secret);
  } else {
    await AsyncStorage.setItem(key, secret);
  }
}

export async function deleteProfileSecret(profileId: string): Promise<void> {
  const key = keyFor(profileId);
  try {
    if (useSecureStore) {
      await SecureStore.deleteItemAsync(key);
    } else {
      await AsyncStorage.removeItem(key);
    }
  } catch {
    // ignore: nothing stored or storage unavailable
  }
}
