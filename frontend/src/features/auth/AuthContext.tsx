import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  ApiRequestError,
  clearDemoSession,
  getCurrentDemoUser,
  hasDemoSession,
  loginDemo,
  logoutDemo,
  type DemoUser,
} from "../../api";

type AuthContextValue = {
  user: DemoUser | null;
  isLoading: boolean;
  errorMessage: string;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<DemoUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (!hasDemoSession()) {
      setIsLoading(false);
      return;
    }

    let active = true;
    getCurrentDemoUser()
      .then((currentUser) => {
        if (active) {
          setUser(currentUser);
        }
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }
        if (
          error instanceof ApiRequestError &&
          error.code === "AUTHENTICATION_REQUIRED"
        ) {
          clearDemoSession();
          return;
        }
        setErrorMessage(
          error instanceof Error ? error.message : "Could not restore the session.",
        );
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  async function signIn(email: string, password: string) {
    const session = await loginDemo(email, password);
    setUser(session.user);
    setErrorMessage("");
  }

  async function signOut() {
    try {
      await logoutDemo();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Could not end the session.",
      );
    } finally {
      clearDemoSession();
      setUser(null);
    }
  }

  return (
    <AuthContext.Provider
      value={{ user, isLoading, errorMessage, signIn, signOut }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider.");
  }
  return context;
}
