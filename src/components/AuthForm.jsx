import { useState } from "react";
import { supabase } from "../lib/supabase";

export default function AuthForm({ session, onAuthSuccess }) {
  const [mode, setMode] = useState("login"); // "login" | "signup"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setMessage("");

    try {
      if (mode === "login") {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) throw signInError;
        onAuthSuccess?.(data.session);
      } else {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (signUpError) throw signUpError;

        if (data.session) {
          onAuthSuccess?.(data.session);
        } else {
          setMessage("Account created. Confirm your email if confirmation is enabled, then log in.");
        }
      }
    } catch (err) {
      setError(err.message || "Authentication failed.");
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    setLoading(true);
    await supabase.auth.signOut();
    setLoading(false);
  }

  if (session?.user) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
        <span className="text-sm">Signed in as <strong>{session.user.email}</strong></span>
        <button
          type="button"
          onClick={handleLogout}
          disabled={loading}
          className="rounded border px-3 py-1.5 text-sm"
        >
          Sign Out
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-sm space-y-3 rounded-xl border p-4">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => { setMode("login"); setError(""); setMessage(""); }}
          className={`flex-1 rounded py-1.5 text-sm ${mode === "login" ? "font-semibold underline" : ""}`}
        >
          Log In
        </button>
        <button
          type="button"
          onClick={() => { setMode("signup"); setError(""); setMessage(""); }}
          className={`flex-1 rounded py-1.5 text-sm ${mode === "signup" ? "font-semibold underline" : ""}`}
        >
          Sign Up
        </button>
      </div>

      <input
        type="email"
        required
        placeholder="Email address"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="w-full rounded border px-3 py-2 text-sm"
      />

      <input
        type="password"
        required
        minLength={6}
        placeholder="Password (min 6 chars)"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        className="w-full rounded border px-3 py-2 text-sm"
      />

      {error && <p className="text-sm text-red-600">{error}</p>}
      {message && <p className="text-sm text-emerald-700">{message}</p>}

      <button
        type="submit"
        disabled={loading}
        className="w-full rounded bg-emerald-600 py-2 text-sm font-medium text-white disabled:opacity-50"
      >
        {loading ? "Please wait..." : mode === "login" ? "Log In" : "Create Account"}
      </button>
    </form>
  );
}