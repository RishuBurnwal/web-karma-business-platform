import { createContext, useContext } from "react";
type User = { username: string; role: "admin" };
export const Auth = createContext<{ user: User; logout: () => Promise<void> } | null>(null);
export const useAuth = () => useContext(Auth)!;
