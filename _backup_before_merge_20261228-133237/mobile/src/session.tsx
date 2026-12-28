import * as SecureStore from "expo-secure-store";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Platform } from "react-native";

import { api, ApiError, IS_PRO, setToken, whenLoggedOut, type Studio } from "./api";

const KEY = "ink-token";

/* The phone keeps the login token encrypted. A browser has no such place, so
   there it is forgotten when the page closes. */
const canStore = Platform.OS !== "web";
const store = (token: string) =>
  !canStore ? undefined : token ? SecureStore.setItemAsync(KEY, token) : SecureStore.deleteItemAsync(KEY);

interface Session {
  studio: Studio | null;
  isLoading: boolean;
  problem: string; // The server could not be asked, but the login is still there
  retry: () => void;
  logIn: (phone: string, password: string) => Promise<void>;
  logOut: () => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

export function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession needs a SessionProvider around it.");
  return session;
}

/* For screens that only open after the login. While logging out, a screen can
   still be there for a moment. */
export const useStudio = () => useSession().studio ?? NOBODY;
const NOBODY: Studio = { name: "", city: "", address: "", slug: "", upiId: "", depositPaise: 0 };

const readStudio = async () => (await api<{ studio: Studio }>("/me")).studio;

export function SessionProvider({ children }: { children: ReactNode }) {
  const [studio, setStudio] = useState<Studio | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [problem, setProblem] = useState("");

  async function forget() {
    setToken("");
    setStudio(null);
    await store("");
  }

  async function open() {
    setIsLoading(true);
    setProblem("");
    try {
      const token = IS_PRO && canStore ? await SecureStore.getItemAsync(KEY) : null;
      if (token) {
        setToken(token);
        setStudio(await readStudio());
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) await forget();
      else setProblem((error as Error).message);
    }
    setIsLoading(false);
  }

  useEffect(() => {
    whenLoggedOut(() => void forget());
    void open();
  }, []);

  async function logIn(phone: string, password: string) {
    const { token } = await api<{ token: string }>("/auth/login", "POST", { phone, password });
    setToken(token);
    await store(token);
    setProblem("");
    setStudio(await readStudio());
  }

  async function logOut() {
    await api("/auth/logout", "POST").catch(() => {}); // Without internet, at least this phone forgets it.
    await forget();
  }

  return (
    <SessionContext.Provider value={{ studio, isLoading, problem, retry: () => void open(), logIn, logOut }}>
      {children}
    </SessionContext.Provider>
  );
}
