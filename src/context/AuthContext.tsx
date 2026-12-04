import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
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
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import { SUPER_ADMIN_EMAIL, type RestaurantAdmin, type UserProfile, type UserRole } from '../types/food';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  adminRecord: RestaurantAdmin | null;
  loading: boolean;
  isSuperAdmin: boolean;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshClaims: () => Promise<void>;
  authError: string | null;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [adminRecord, setAdminRecord] = useState<RestaurantAdmin | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const syncUserAndClaims = async (firebaseUser: User) => {
    const email = (firebaseUser.email || '').trim().toLowerCase();
    const isSuper = email === SUPER_ADMIN_EMAIL;
    const role: UserRole = isSuper ? 'super_admin' : 'restaurant_admin';

    const userRef = doc(db, 'users', firebaseUser.uid);
    try {
      const snap = await getDoc(userRef);
      const displayName = (firebaseUser.displayName || email.split('@')[0] || 'Foydalanuvchi').slice(0, 120);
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
        if (existing.displayName !== displayName || existing.email !== (firebaseUser.email || email)) {
          await updateDoc(userRef, {
            displayName,
            email: firebaseUser.email || email,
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

    // Check if there is an invited RestaurantAdmin record matching this email and claim it
    if (firebaseUser.email) {
      try {
        const adminQ = query(
          collection(db, 'restaurantAdmins'),
          where('email', '==', firebaseUser.email),
        );
        const adminSnaps = await getDocs(adminQ);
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

          // Claim any restaurants assigned to this adminId that are active (paused == false)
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
        // Non-fatal if user is just a guest or staff without admin record
        console.warn('Admin da’vo tekshiruvida xabar:', err);
      }
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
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

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Google orqali kirishda xatolik.';
      setAuthError(message);
    }
  };

  const signOut = async () => {
    await firebaseSignOut(auth);
  };

  const refreshClaims = async () => {
    if (auth.currentUser) {
      await syncUserAndClaims(auth.currentUser);
    }
  };

  const isSuperAdmin = Boolean(
    user?.email && user.email.trim().toLowerCase() === SUPER_ADMIN_EMAIL,
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        adminRecord,
        loading,
        isSuperAdmin,
        signInWithGoogle,
        signOut,
        refreshClaims,
        authError,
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
