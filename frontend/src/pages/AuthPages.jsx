import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { AlertCircle, Eye, EyeOff, Leaf, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/vayu/brand";
import { useAuth } from "@/context/AuthContext";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const Side = ({ heading }) => (
  <div className="vh-grain relative hidden flex-col justify-between overflow-hidden bg-[#062319] p-12 lg:flex lg:w-[44%]">
    <Logo light />
    <div className="relative z-10">
      <Leaf className="mb-6 h-10 w-10 text-emerald-300" />
      <h2 className="font-display text-4xl font-extrabold leading-tight tracking-tight text-white">{heading}</h2>
      <p className="mt-4 max-w-sm text-emerald-100/70">Air quality, 72-hour forecasts and personalised health guidance for cities across India.</p>
    </div>
    <p className="text-xs text-emerald-100/50">General information only · not medical advice</p>
    <div className="absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-emerald-500/20 blur-3xl" />
  </div>
);

const Frame = ({ heading, children }) => (
  <div className="flex min-h-screen bg-white">
    <Side heading={heading} />
    <div className="flex flex-1 flex-col items-center justify-center gap-6 bg-[#f6faf7] px-4 py-10">
      <div className="lg:hidden"><Logo /></div>
      <div className="vh-card w-full max-w-[420px] p-7 sm:p-8">{children}</div>
    </div>
  </div>
);

const Field = ({ id, label, error, children }) => (
  <div className="space-y-1.5">
    <Label htmlFor={id}>{label}</Label>
    {children}
    {error && <p data-testid={`${id}-error`} className="text-xs text-red-600">{error}</p>}
  </div>
);

const PasswordInput = ({ id, value, onChange, autoComplete, placeholder }) => {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input id={id} data-testid={`${id}-input`} type={show ? "text" : "password"} value={value} onChange={onChange} autoComplete={autoComplete} placeholder={placeholder} className="h-11 rounded-xl pr-11" />
      <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"} data-testid={`${id}-toggle`} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-emerald-800">
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
};

const FormError = ({ message }) =>
  message ? (
    <div role="alert" data-testid="auth-form-error" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{message}
    </div>
  ) : null;

export const SignInPage = () => {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: "", password: "" });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!loading && user) return <Navigate to={location.state?.from || "/dashboard"} replace />;

  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!EMAIL_RE.test(form.email)) errs.email = "Enter a valid email address";
    if (!form.password) errs.password = "Enter your password";
    setErrors(errs);
    setServerError("");
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      await login(form.email.trim(), form.password);
      toast.success("Welcome back");
      navigate(location.state?.from || "/dashboard", { replace: true });
    } catch (err) {
      setServerError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Frame heading="Welcome back to cleaner breathing.">
      <div data-testid="sign-in-container">
        <h1 className="font-display text-2xl font-bold text-emerald-950">Log in</h1>
        <p className="mb-6 mt-1 text-sm text-slate-600">Access your air quality dashboard.</p>
        <form onSubmit={submit} noValidate className="space-y-4">
          <FormError message={serverError} />
          <Field id="login-email" label="Email" error={errors.email}>
            <Input id="login-email" data-testid="login-email-input" type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@example.com" className="h-11 rounded-xl" />
          </Field>
          <Field id="login-password" label="Password" error={errors.password}>
            <PasswordInput id="login-password" value={form.password} autoComplete="current-password" onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Your password" />
          </Field>
          <Button type="submit" disabled={busy} data-testid="login-submit-button" className="h-11 w-full rounded-xl bg-emerald-800 hover:bg-emerald-900">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Log in"}
          </Button>
        </form>
        <p className="mt-6 text-center text-sm text-slate-600">
          New to VayuHealth? <Link to="/sign-up" data-testid="go-to-signup-link" className="font-semibold text-emerald-700 hover:text-emerald-900">Create an account</Link>
        </p>
      </div>
    </Frame>
  );
};

export const SignUpPage = () => {
  const { user, loading, register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ full_name: "", email: "", password: "", confirm_password: "" });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!loading && user) return <Navigate to="/dashboard" replace />;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const validate = () => {
    const e = {};
    if (form.full_name.trim().length < 2) e.full_name = "Enter your full name";
    if (!EMAIL_RE.test(form.email)) e.email = "Enter a valid email address";
    if (form.password.length < 8) e.password = "Use at least 8 characters";
    else if (!/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) e.password = "Include at least one letter and one number";
    if (form.confirm_password !== form.password) e.confirm_password = "Passwords do not match";
    return e;
  };

  const submit = async (ev) => {
    ev.preventDefault();
    const errs = validate();
    setErrors(errs);
    setServerError("");
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      await register({ ...form, full_name: form.full_name.trim(), email: form.email.trim() });
      toast.success("Account created. Welcome to VayuHealth!");
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setServerError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Frame heading="Start protecting your lungs today.">
      <div data-testid="sign-up-container">
        <h1 className="font-display text-2xl font-bold text-emerald-950">Create your account</h1>
        <p className="mb-6 mt-1 text-sm text-slate-600">Free personalised air quality guidance.</p>
        <form onSubmit={submit} noValidate className="space-y-4">
          <FormError message={serverError} />
          <Field id="register-name" label="Full name" error={errors.full_name}>
            <Input id="register-name" data-testid="register-name-input" autoComplete="name" value={form.full_name} onChange={set("full_name")} placeholder="Aarav Mehta" className="h-11 rounded-xl" />
          </Field>
          <Field id="register-email" label="Email" error={errors.email}>
            <Input id="register-email" data-testid="register-email-input" type="email" autoComplete="email" value={form.email} onChange={set("email")} placeholder="you@example.com" className="h-11 rounded-xl" />
          </Field>
          <Field id="register-password" label="Password" error={errors.password}>
            <PasswordInput id="register-password" value={form.password} autoComplete="new-password" onChange={set("password")} placeholder="At least 8 characters" />
          </Field>
          <Field id="register-confirm" label="Confirm password" error={errors.confirm_password}>
            <PasswordInput id="register-confirm" value={form.confirm_password} autoComplete="new-password" onChange={set("confirm_password")} placeholder="Re-enter password" />
          </Field>
          <p className="text-xs text-slate-500">Password needs 8+ characters with at least one letter and one number.</p>
          <Button type="submit" disabled={busy} data-testid="register-submit-button" className="h-11 w-full rounded-xl bg-emerald-800 hover:bg-emerald-900">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create account"}
          </Button>
        </form>
        <p className="mt-6 text-center text-sm text-slate-600">
          Already registered? <Link to="/sign-in" data-testid="go-to-login-link" className="font-semibold text-emerald-700 hover:text-emerald-900">Log in</Link>
        </p>
      </div>
    </Frame>
  );
};
