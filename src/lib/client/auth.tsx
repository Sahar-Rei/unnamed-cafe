"use client";
import { useQueryClient } from "@tanstack/react-query";
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { createContext, useContext, useEffect, useState } from "react";
import type { UserProfile } from "@/lib/shared/types";
import { api } from "./api";
import { firebase } from "./firebase";

interface AuthState {
  profile: UserProfile | null;
  loading: boolean;
  error: string | null;
  signIn: () => Promise<void>;
  logOut: () => Promise<void>;
}
const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const queries = useQueryClient();

  useEffect(() => {
    const { auth, db } = firebase();
    let unsubscribe: (() => void) | undefined;
    let generation = 0;
    const stop = onAuthStateChanged(auth, async (user) => {
      const mine = ++generation;
      unsubscribe?.();
      queries.clear(); // never show one user's cached data to the next
      setProfile(null);
      if (!user) return setLoading(false);
      setLoading(true);
      try {
        const { claimsChanged } = await api<{ claimsChanged: boolean }>("/api/auth/sync", { method: "POST" });
        if (claimsChanged) await user.getIdToken(true);
        if (mine !== generation) return;
        // Live profile: balance and role changes show up without reloading.
        unsubscribe = onSnapshot(doc(db, "users", user.uid), async (snap) => {
          const next = (snap.data() as UserProfile) ?? null;
          try {
            // A role change made by an admin: get a token carrying the new claim first.
            if (next && !next.disabled && (await user.getIdTokenResult()).claims.role !== next.role) {
              await api("/api/auth/sync", { method: "POST" });
              await user.getIdToken(true);
              queries.clear();
            }
          } catch (e) { setError((e as Error).message); }
          if (mine !== generation) return;
          setProfile(next);
          setLoading(false);
        }, (e) => { setError(e.message); setLoading(false); });
      } catch (e) {
        setError((e as Error).message);
        setLoading(false);
      }
    });
    return () => { stop(); unsubscribe?.(); };
  }, [queries]);

  const signIn = async () => {
    setError(null);
    try { await signInWithPopup(firebase().auth, new GoogleAuthProvider()); }
    catch (e) { setError((e as Error).message); }
  };
  const logOut = () => signOut(firebase().auth);

  return <AuthContext.Provider value={{ profile, loading, error, signIn, logOut }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
