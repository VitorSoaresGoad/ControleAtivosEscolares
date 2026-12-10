import { getRedirectResult, signInWithPopup, signInWithRedirect } from 'firebase/auth';
import { auth, microsoftProvider } from './firebase';

if (typeof window !== 'undefined') {
  void getRedirectResult(auth).catch(err => {
    console.warn('Retorno de redirecionamento OAuth ignorado:', err);
  });
}

export async function signInWithMicrosoft() {
  try {
    return await signInWithPopup(auth, microsoftProvider);
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(auth, microsoftProvider);
      return null;
    }
    throw error;
  }
}
