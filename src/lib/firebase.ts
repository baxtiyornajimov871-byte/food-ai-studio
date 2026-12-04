import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export { firebaseConfig };

const app = initializeApp(firebaseConfig);

// CRITICAL: Pass firestoreDatabaseId from firebase-applet-config.json
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export function normalizeLoginToEmail(loginOrEmail: string): string {
  const trimmed = loginOrEmail.trim().toLowerCase();
  if (!trimmed) return '';
  if (trimmed.includes('@')) return trimmed;
  const slug = trimmed.replace(/[^a-z0-9._-]+/g, '');
  return slug ? `${slug}@food.uz` : '';
}

export function formatAuthErrorUz(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : String(err || '');

  if (code === 'auth/operation-not-allowed' || msg.includes('operation-not-allowed')) {
    return 'Firebase Console’da Login/Parol (Email/Password) usuli yoqilmagan. Authentication → Sign-in method bo‘limidan Email/Password ni yoqing.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found' ||
    msg.includes('invalid-credential')
  ) {
    return 'Login (email) yoki parol noto‘g‘ri.';
  }
  if (code === 'auth/email-already-in-use' || msg.includes('email-already-in-use')) {
    return 'Bu login yoki email allaqachon ro‘yxatdan o‘tgan.';
  }
  if (code === 'auth/weak-password' || msg.includes('weak-password')) {
    return 'Parol kamida 6 ta belgidan iborat bo‘lishi kerak.';
  }
  if (code === 'auth/invalid-email' || msg.includes('invalid-email')) {
    return 'Login yoki email formati noto‘g‘ri (faqat lotin harflari, raqamlar yoki email kiriting).';
  }
  if (code === 'auth/too-many-requests' || msg.includes('too-many-requests')) {
    return 'Juda ko‘p urinish. Biroz kutib qayta urinib ko‘ring.';
  }
  return msg || 'Kirishda xatolik yuz berdi.';
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firebase konfiguratsiyasini tekshiring: mijoz oflayn.');
    }
  }
}

void testConnection();
