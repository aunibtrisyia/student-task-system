
import { useState } from "react";

import { supabase } from "../supabase";
import "../App.css";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isRegistering, setIsRegistering] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    const cleanEmail = email.trim();

    if (!cleanEmail || !password) {
      setError("Please enter your email and password.");
      return;
    }

    if (password.length < 6) {
      setError("Password must contain at least 6 characters.");
      return;
    }

    setLoading(true);

    try {
      if (isRegistering) {
        const { data, error: signUpError } =
          await supabase.auth.signUp({
            email: cleanEmail,
            password,
          });

        if (signUpError) throw signUpError;

        if (data.session) {
          setSuccess("Your account has been created successfully!");
        } else {
          setSuccess(
            "Account created! Please check your email to confirm your account before logging in."
          );
        }
      } else {
        const { error: signInError } =
          await supabase.auth.signInWithPassword({
            email: cleanEmail,
            password,
          });

        if (signInError) throw signInError;
      }
    } catch (err) {
      const messages = {
        "Invalid login credentials":
          "Incorrect email or password. Please try again.",
        "User already registered":
          "This email is already registered.",
        "Password should be at least 6 characters":
          "Password must contain at least 6 characters.",
        "Email not confirmed":
          "Please confirm your email before logging in.",
      };

      setError(
        messages[err.message] ||
          err.message ||
          "Something went wrong. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="auth-page">
      <div className="auth-decoration decoration-one"></div>
      <div className="auth-decoration decoration-two"></div>

      <section className="auth-card">
        <div className="auth-brand">
          <div className="auth-logo">✿</div>
          <span>STUDYSPACE</span>
        </div>

        <div className="auth-illustration">
          <span>🌷</span>
          <span>📚</span>
          <span>✨</span>
        </div>

        <div className="auth-heading">
          <p className="auth-eyebrow">
            YOUR LITTLE PRODUCTIVITY CORNER
          </p>

          <h1>
            {isRegistering
              ? "Create your space."
              : "Welcome back."}
          </h1>

          <p>
            {isRegistering
              ? "Start organising your tasks and making progress."
              : "A fresh start begins with one little step."}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="form-container">
          <div className="form-group">
            <label htmlFor="email">Email address</label>

            <input
              id="email"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="password">Password</label>

            <input
              id="password"
              type="password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={
                isRegistering
                  ? "new-password"
                  : "current-password"
              }
              required
            />
          </div>

          {error && (
            <div className="error-message">
              {error}
            </div>
          )}

          {success && (
            <div className="success-message">
              {success}
            </div>
          )}

          <button
            type="submit"
            className="primary-button auth-submit"
            disabled={loading}
          >
            {loading
              ? "Please wait..."
              : isRegistering
                ? "Create Account"
                : "Login to My Space"}
          </button>
        </form>

        <div className="auth-switch">
          <p>
            {isRegistering
              ? "Already have an account?"
              : "New around here?"}
          </p>

          <button
            type="button"
            className="auth-switch-button"
            onClick={() => {
              setIsRegistering(!isRegistering);
              setError("");
              setSuccess("");
            }}
          >
            {isRegistering
              ? "Login instead"
              : "Create an account"}
          </button>
        </div>

        <div className="auth-footer">
          Made for your goals, one task at a time ♡
        </div>
      </section>
    </main>
  );
}
