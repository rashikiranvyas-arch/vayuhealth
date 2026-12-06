import { SignIn, SignUp } from "@clerk/react";
import { Logo } from "@/components/vayu/brand";
import { Leaf } from "lucide-react";

const Side = ({ heading }) => (
  <div className="vh-grain relative hidden flex-col justify-between overflow-hidden bg-[#062319] p-12 lg:flex lg:w-[44%]">
    <Logo light />
    <div className="relative z-10">
      <Leaf className="mb-6 h-10 w-10 text-emerald-300" />
      <h2 className="font-display text-4xl font-extrabold leading-tight tracking-tight text-white">{heading}</h2>
      <p className="mt-4 max-w-sm text-emerald-100/70">Air quality, 72-hour forecasts and personalised health guidance for cities across India.</p>
    </div>
    <p className="text-xs text-emerald-100/50">Demonstration data only · not medical advice</p>
    <div className="absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-emerald-500/20 blur-3xl" />
  </div>
);

const Frame = ({ heading, children }) => (
  <div className="flex min-h-screen bg-white">
    <Side heading={heading} />
    <div className="flex flex-1 flex-col items-center justify-center gap-6 bg-[#f6faf7] px-4 py-10">
      <div className="lg:hidden"><Logo /></div>
      {children}
    </div>
  </div>
);

export const SignInPage = () => (
  <Frame heading="Welcome back to cleaner breathing.">
    <div data-testid="sign-in-container"><SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" withSignUp /></div>
  </Frame>
);

export const SignUpPage = () => (
  <Frame heading="Start protecting your lungs today.">
    <div data-testid="sign-up-container"><SignUp routing="path" path="/sign-up" signInUrl="/sign-in" /></div>
  </Frame>
);
