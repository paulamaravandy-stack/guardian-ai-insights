import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { ShieldCheck, Mail, Lock, User, ArrowRight } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in - OSUSUGUARD AI" },
      { name: "description", content: "Sign in to the OSUSUGUARD AI fraud detection platform." },
    ],
  }),
  component: AuthPage,
});

type Mode = "login" | "register" | "forgot";
type StoredUser = { email: string; password: string; fullName: string };

function getUsers(): StoredUser[] {
  try {
    return JSON.parse(localStorage.getItem("osusuguard_users") || "[]");
  } catch {
    return [];
  }
}

function AuthPage() {
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const users = getUsers();

      if (mode === "login") {
        const found = users.find((u) => u.email === cleanEmail && u.password === password);
        if (!found) throw new Error("Invalid email or password");
        localStorage.setItem("osusuguard_session", JSON.stringify({ email: found.email, fullName: found.fullName }));
        toast.success("Welcome back!");
        navigate({ to: "/dashboard" });
      } else if (mode === "register") {
        if (users.some((u) => u.email === cleanEmail)) throw new Error("Account already exists. Please sign in.");
        if (password.length < 6) throw new Error("Password must be at least 6 characters");
        const newUser = { email: cleanEmail, password, fullName: fullName || cleanEmail };
        localStorage.setItem("osusuguard_users", JSON.stringify([...users, newUser]));
        localStorage.setItem("osusuguard_session", JSON.stringify({ email: newUser.email, fullName: newUser.fullName }));
        toast.success("Account created!");
        navigate({ to: "/dashboard" });
      } else {
        toast.success("If this email exists, you can now sign in with a new account.");
        setMode("login");
      }
    } catch (err: any) {
      toast.error(err.message || "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 px-4">
      <div className="w-full max-w-md bg-white rounded-2xl p-8 shadow-xl">
        <div className="flex items-center gap-2 mb-2">
          <ShieldCheck className="text-emerald-600" />
          <h1 className="text-2xl font-bold">OSUSUGUARD AI</h1>
        </div>
        <p className="text-slate-500 mb-6">{mode === "login" ? "Sign in to continue" : mode === "register" ? "Create your account" : "Reset password"}</p>
        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "register" && (
            <div className="flex items-center gap-2 border rounded-lg px-3 py-2">
              <User size={18} />
              <input className="w-full outline-none" placeholder="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
            </div>
          )}
          <div className="flex items-center gap-2 border rounded-lg px-3 py-2">
            <Mail size={18} />
            <input className="w-full outline-none" type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          {mode !== "forgot" && (
            <div className="flex items-center gap-2 border rounded-lg px-3 py-2">
              <Lock size={18} />
              <input className="w-full outline-none" type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
          )}
          <button disabled={loading} className="w-full bg-emerald-600 text-white py-3 rounded-lg font-semibold flex items-center justify-center gap-2">
            {loading ? "Please wait..." : mode === "login" ? "Sign In" : mode === "register" ? "Create Account" : "Continue"} <ArrowRight size={18} />
          </button>
        </form>
        <div className="flex justify-between mt-4 text-sm text-emerald-700">
          <button onClick={() => setMode(mode === "login" ? "register" : "login")}>{mode === "login" ? "Create account" : "Back to Sign In"}</button>
          <button onClick={() => setMode("forgot")}>Forgot password?</button>
        </div>
      </div>
    </div>
  );
    }
