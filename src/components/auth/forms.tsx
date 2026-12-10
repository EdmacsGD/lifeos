"use client";

import { Eye, EyeOff, MailCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { authErrorMessage, safeNext } from "@/lib/auth-errors";
import { getSupabase } from "@/lib/supabase/client";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const noopSubscribe = () => () => {};

function PasswordInput(props: React.ComponentProps<typeof Input>) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={show ? "text" : "password"} className="pr-11" />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? "Hide password" : "Show password"}
        className="absolute right-1 top-1 inline-flex size-8 items-center justify-center rounded-[8px] text-ink-3 hover:bg-surface-3 hover:text-ink"
      >
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

function FormHeader({ title, description }: { title: string; description: React.ReactNode }) {
  return (
    <div className="mb-7 space-y-1.5">
      <h1 className="font-display text-[28px] font-semibold leading-tight tracking-[-0.025em]">{title}</h1>
      <p className="text-sm text-ink-2">{description}</p>
    </div>
  );
}

function FormAlert({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-[10px] border border-danger/30 bg-danger/8 px-3 py-2.5 text-sm text-ink">
      {message}
    </p>
  );
}

function CheckInbox({ email, title, body, onBack }: { email: string; title: string; body: string; onBack?: () => void }) {
  return (
    <div className="space-y-5">
      <div className="inline-flex size-12 items-center justify-center rounded-[14px] bg-accent/12 text-accent">
        <MailCheck className="size-6" />
      </div>
      <FormHeader title={title} description={<>{body} We sent it to <strong className="font-semibold text-ink">{email}</strong>.</>} />
      <p className="text-sm text-ink-2">Not there? Check spam, or wait a minute and try again.</p>
      {onBack ? (
        <Button variant="secondary" onClick={onBack}>
          Use a different email
        </Button>
      ) : null}
    </div>
  );
}

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [pending, setPending] = useState(false);

  // Errors passed back in the URL by the email-link handler (server render: none).
  const urlError = useSyncExternalStore(
    noopSubscribe,
    () => new URLSearchParams(window.location.search).get("error"),
    () => null,
  );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!EMAIL_RE.test(email.trim())) return setError("Enter a valid email address.");
    if (!password) return setError("Enter your password.");
    setPending(true);
    const { error } = await getSupabase().auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      setPending(false);
      setUnconfirmed(error.code === "email_not_confirmed");
      return setError(authErrorMessage(error));
    }
    const next = safeNext(new URLSearchParams(window.location.search).get("next"));
    router.replace(next);
    router.refresh();
  };

  const resend = async () => {
    const { error } = await getSupabase().auth.resend({
      type: "signup",
      email: email.trim(),
      options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=/dashboard` },
    });
    if (error) toast.error(authErrorMessage(error));
    else toast.success("Confirmation email sent again.");
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <FormHeader title="Welcome back" description="Sign in to pick up where you left off." />
      <FormAlert message={error ?? urlError} />
      {unconfirmed ? (
        <Button type="button" variant="secondary" className="w-full" onClick={resend}>
          Send the confirmation email again
        </Button>
      ) : null}
      <Field label="Email" htmlFor="email">
        <Input id="email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
      </Field>
      {/* The reset link sits beside the label, outside it, so the field's name stays "Password". */}
      <div className="relative">
        <Field label="Password" htmlFor="password">
          <PasswordInput id="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Link href="/forgot-password" className="absolute right-0 top-0 text-[13px] text-accent hover:underline">
          Forgot it?
        </Link>
      </div>
      <Button type="submit" size="lg" className="w-full" loading={pending}>
        Sign in
      </Button>
      <p className="pt-2 text-center text-sm text-ink-2">
        New here?{" "}
        <Link href="/signup" className="font-medium text-accent hover:underline">
          Create an account
        </Link>
      </p>
    </form>
  );
}

export function SignupForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError("Tell us what to call you.");
    if (!EMAIL_RE.test(email.trim())) return setError("Enter a valid email address.");
    if (password.length < 8) return setError("Use at least 8 characters for the password.");
    setPending(true);
    const { data, error } = await getSupabase().auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { display_name: name.trim() },
        emailRedirectTo: `${window.location.origin}/auth/callback?next=/dashboard`,
      },
    });
    setPending(false);
    if (error) return setError(authErrorMessage(error));
    if (data.session) {
      // Email confirmation is off in this project: the user is signed in already.
      router.replace("/dashboard");
      router.refresh();
      return;
    }
    // With confirmation on, Supabase hides whether the email is already registered.
    if (data.user && data.user.identities?.length === 0) {
      return setError("An account with this email already exists. Sign in instead.");
    }
    setSentTo(email.trim());
  };

  if (sentTo) {
    return <CheckInbox email={sentTo} title="Confirm your email" body="Open the link in the email to activate your account." onBack={() => setSentTo(null)} />;
  }

  const strength = password.length === 0 ? 0 : password.length < 8 ? 1 : /[A-Z]/.test(password) && /\d/.test(password) && password.length >= 12 ? 3 : 2;

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <FormHeader title="Create your account" description="Free, private to you, and ready in under a minute." />
      <FormAlert message={error} />
      <Field label="Name" htmlFor="name">
        <Input id="name" autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={80} />
      </Field>
      <Field label="Email" htmlFor="email">
        <Input id="email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field label="Password" htmlFor="password" hint="At least 8 characters. Longer is stronger.">
        <PasswordInput id="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <div className="flex gap-1" aria-hidden>
          {[1, 2, 3].map((n) => (
            <span
              key={n}
              className="h-1 flex-1 rounded-full transition-colors"
              style={{ background: strength >= n ? (strength === 1 ? "var(--danger)" : strength === 2 ? "var(--warning)" : "var(--success)") : "var(--surface-3)" }}
            />
          ))}
        </div>
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={pending}>
        Create account
      </Button>
      <p className="pt-2 text-center text-sm text-ink-2">
        Have an account?{" "}
        <Link href="/login" className="font-medium text-accent hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!EMAIL_RE.test(email.trim())) return setError("Enter a valid email address.");
    setPending(true);
    const { error } = await getSupabase().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    });
    setPending(false);
    if (error) return setError(authErrorMessage(error));
    setSentTo(email.trim());
  };

  if (sentTo) {
    return <CheckInbox email={sentTo} title="Check your inbox" body="If an account exists for this address, the email has a link to set a new password." onBack={() => setSentTo(null)} />;
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <FormHeader title="Reset your password" description="Enter your email and we will send you a link to choose a new one." />
      <FormAlert message={error} />
      <Field label="Email" htmlFor="email">
        <Input id="email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={pending}>
        Send reset link
      </Button>
      <p className="pt-2 text-center text-sm text-ink-2">
        Remembered it?{" "}
        <Link href="/login" className="font-medium text-accent hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}

export function ResetPasswordForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) return setError("Use at least 8 characters.");
    if (password !== confirm) return setError("The two passwords do not match.");
    setPending(true);
    const { error } = await getSupabase().auth.updateUser({ password });
    setPending(false);
    if (error) return setError(authErrorMessage(error));
    toast.success("Password updated");
    router.replace("/dashboard");
    router.refresh();
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <FormHeader title="Choose a new password" description="You are signed in through the email link. Set a new password to finish." />
      <FormAlert message={error} />
      <Field label="New password" htmlFor="password">
        <PasswordInput id="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
      </Field>
      <Field label="Repeat new password" htmlFor="confirm">
        <PasswordInput id="confirm" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={pending}>
        Save password
      </Button>
    </form>
  );
}
