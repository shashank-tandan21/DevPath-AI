import { initializeApp } from "firebase/app";
import { GoogleAuthProvider, inMemoryPersistence, initializeAuth, signInWithCredential } from "firebase/auth";

// These values only name the Firebase project. They're meant to be public and give no access by themselves.
const app = initializeApp({
  apiKey: "AIzaSyAYGTYhU_BAIzQrzJX0wKPp-0x-0mZj1-Q",
  authDomain: "devpath-21.firebaseapp.com",
  projectId: "devpath-21",
  storageBucket: "devpath-21.firebasestorage.app",
  messagingSenderId: "436493553001",
  appId: "1:436493553001:web:e9e3bcfcfefa4b864941f8",
});

// The backend's cookie keeps people signed in, so Firebase doesn't need to store anything in the browser
const auth = initializeAuth(app, { persistence: inMemoryPersistence });

/** Signs in to Firebase with a Google ID token. Returns a Firebase ID token for the backend to verify. */
export const signInToFirebase = async (googleToken: string): Promise<string> => {
  const { user } = await signInWithCredential(auth, GoogleAuthProvider.credential(googleToken));
  return user.getIdToken();
};
