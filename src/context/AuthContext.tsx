import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  formatAuthErrorUz,
  handleFirestoreError,
  normalizeLoginToEmail,
  OperationType,
} from '../lib/firebase';
import { SUPER_ADMIN_EMAIL, type RestaurantAdmin, type UserProfile, type UserRole } from '../types/food';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  adminRecord: RestaurantAdmin | null;
  loading: boolean;
  isEmailVerified: boolean;
  isSuperAdmin: boolean;
  isSuperAdminPendingVerification: boolean;
  signInWithPassword: (loginOrEmail: string, password: string) => Promise<void>;
  registerWithPassword: (
    name: string,
    loginOrEmail: string,
    password: string,
    sendVerification?: boolean,
  ) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshAuthUser: () => Promise<boolean>;
  signOut: () => Promise<void>;
  refreshClaims: () => Promise<void>;
  authError: string | null;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isEmailVerified, setIsEmailVerified] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [adminRecord, setAdminRecord] = useState<RestaurantAdmin | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const syncUserAndClaims = async (firebaseUser: User) => {
    const email = (firebaseUser.email || '').trim().toLowerCase();
    const isSuper = email === SUPER_ADMIN_EMAIL && firebaseUser.emailVerified;
    const role: UserRole = isSuper ? 'super_admin' : 'restaurant_admin';

    const userRef = doc(db, 'users', firebaseUser.uid);
    try {
      const snap = await getDoc(userRef);
      const displayName = (
        firebaseUser.displayName ||
        email.split('@')[0] ||
        'Foydalanuvchi'
      ).slice(0, 120);
      if (!snap.exists()) {
        await setDoc(userRef, {
          uid: firebaseUser.uid,
          email: firebaseUser.email || email,
          displayName,
          role,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const existing = snap.data() as UserProfile;
        const needsSuperUpgrade = isSuper && existing.role !== 'super_admin';
        if (
          existing.displayName !== displayName ||
          existing.email !== (firebaseUser.email || email) ||
          needsSuperUpgrade
        ) {
          await updateDoc(userRef, {
            displayName,
            email: firebaseUser.email || email,
            ...(needsSuperUpgrade ? { role: 'super_admin' } : {}),
            updatedAt: serverTimestamp(),
          });
        }
      }
      const updatedSnap = await getDoc(userRef);
      if (updatedSnap.exists()) {
        setProfile(updatedSnap.data() as UserProfile);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}`);
    }

    // Check if there is an invited or assigned RestaurantAdmin record
    try {
      let adminSnaps = await getDocs(
        query(collection(db, 'restaurantAdmins'), where('ownerUid', '==', firebaseUser.uid)),
      );
      if (adminSnaps.empty && email) {
        adminSnaps = await getDocs(
          query(collection(db, 'restaurantAdmins'), where('email', '==', email)),
        );
      }
      if (!adminSnaps.empty) {
        const adminDoc = adminSnaps.docs[0];
        const data = adminDoc.data() as RestaurantAdmin;
        if (!data.ownerUid || data.ownerUid !== firebaseUser.uid) {
          await updateDoc(doc(db, 'restaurantAdmins', adminDoc.id), {
            ownerUid: firebaseUser.uid,
            updatedAt: serverTimestamp(),
          });
        }
        setAdminRecord({ ...data, ownerUid: firebaseUser.uid });

        // Claim any active restaurants assigned to this adminId
        const restQ = query(
          collection(db, 'restaurants'),
          where('adminId', '==', adminDoc.id),
          where('paused', '==', false),
        );
        const restSnaps = await getDocs(restQ);
        if (!restSnaps.empty) {
          const batch = writeBatch(db);
          let needsCommit = false;
          restSnaps.docs.forEach((rDoc) => {
            const rData = rDoc.data();
            if (rData.ownerUid !== firebaseUser.uid) {
              batch.update(doc(db, 'restaurants', rDoc.id), {
                ownerUid: firebaseUser.uid,
                updatedAt: serverTimestamp(),
              });
              needsCommit = true;
            }
          });
          if (needsCommit) {
            await batch.commit();
          }
        }
      } else {
        setAdminRecord(null);
      }
    } catch (err) {
      console.warn('Admin da’vo tekshiruvida xabar:', err);
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setIsEmailVerified(Boolean(firebaseUser?.emailVerified));
      if (firebaseUser) {
        try {
          await syncUserAndClaims(firebaseUser);
          setAuthError(null);
        } catch (err) {
          setAuthError(err instanceof Error ? err.message : 'Kirishda xatolik yuz berdi.');
        }
      } else {
        setProfile(null);
        setAdminRecord(null);
      }
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const signInWithPassword = async (loginOrEmail: string, password: string) => {
    setAuthError(null);
    const email = normalizeLoginToEmail(loginOrEmail);
    if (!email) {
      const msg = 'Login yoki emailni kiriting.';
      setAuthError(msg);
      throw new Error(msg);
    }
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      const message = formatAuthErrorUz(err);
      setAuthError(message);
      throw new Error(message);
    }
  };

  const registerWithPassword = async (
    name: string,
    loginOrEmail: string,
    password: string,
    verifyEmail = false,
  ) => {
    setAuthError(null);
    const email = normalizeLoginToEmail(loginOrEmail);
    if (!email) {
      const msg = 'Login yoki emailni to‘g‘ri kiriting.';
      setAuthError(msg);
      throw new Error(msg);
    }
    if (password.length < 6) {
      const msg = 'Parol kamida 6 ta belgidan iborat bo‘lishi kerak.';
      setAuthError(msg);
      throw new Error(msg);
    }
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      const cleanName = name.trim().slice(0, 120);
      if (cleanName) {
        await updateProfile(cred.user, { displayName: cleanName });
      }
      if (verifyEmail && !cred.user.emailVerified) {
        await sendEmailVerification(cred.user);
      }
      await syncUserAndClaims(cred.user);
    } catch (err) {
      const message = formatAuthErrorUz(err);
      setAuthError(message);
      throw new Error(message);
    }
  };

  const resendVerificationEmail = async () => {
    setAuthError(null);
    if (!auth.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
    } catch (err) {
      const message = formatAuthErrorUz(err);
      setAuthError(message);
      throw new Error(message);
    }
  };

  const refreshAuthUser = async (): Promise<boolean> => {
    setAuthError(null);
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    const verified = Boolean(auth.currentUser.emailVerified);
    setIsEmailVerified(verified);
    setUser(auth.currentUser);
    await syncUserAndClaims(auth.currentUser);
    return verified;
  };

  const signOut = async () => {
    setAuthError(null);
    await firebaseSignOut(auth);
  };

  const refreshClaims = async () => {
    if (auth.currentUser) {
      await syncUserAndClaims(auth.currentUser);
    }
  };

  const clearAuthError = () => setAuthError(null);

  const normalizedEmail = (user?.email || '').trim().toLowerCase();
  const isSuperAdmin = Boolean(normalizedEmail === SUPER_ADMIN_EMAIL && isEmailVerified);
  const isSuperAdminPendingVerification = Boolean(
    normalizedEmail === SUPER_ADMIN_EMAIL && !isEmailVerified,
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        adminRecord,
        loading,
        isEmailVerified,
        isSuperAdmin,
        isSuperAdminPendingVerification,
        signInWithPassword,
        registerWithPassword,
        resendVerificationEmail,
        refreshAuthUser,
        signOut,
        refreshClaims,
        authError,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth AuthProvider ichida ishlatilishi kerak.');
  return ctx;
}
