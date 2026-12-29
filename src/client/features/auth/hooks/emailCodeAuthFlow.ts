import type { useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import type {
  AuthFlowMode,
  EmailCodeStage,
  UseEmailCodeAuthResult,
} from '#/client/features/auth/types/auth-flows';
import { emptyOnboardingSearch } from '#/client/features/onboarding/helpers/search';

type ClerkIssue =
  | string
  | { message?: string; longMessage?: string }
  | null
  | undefined;

export type EmailSignInResource = {
  create: (args: { identifier: string }) => Promise<{ error: ClerkIssue }>;
  emailCode: {
    sendCode: (args: {
      emailAddress: string;
    }) => Promise<{ error: ClerkIssue }>;
    verifyCode: (args: { code: string }) => Promise<{ error: ClerkIssue }>;
  };
  status: string | null;
};

export type EmailSignUpResource = {
  create: (args: { emailAddress: string }) => Promise<{ error: ClerkIssue }>;
  verifications: {
    sendEmailCode: () => Promise<{ error: ClerkIssue }>;
    verifyEmailCode: (args: { code: string }) => Promise<{ error: ClerkIssue }>;
  };
  status: string | null;
};

type StartResult = { error: string | null };
type VerifyResult = { error?: string; complete?: boolean; status?: string };

export function useEmailCodeAuthFlow(args: {
  initialMode?: AuthFlowMode;
  signIn: EmailSignInResource | null | undefined;
  signUp: EmailSignUpResource | null | undefined;
  complete: (
    mode: AuthFlowMode,
    resource: EmailSignInResource | EmailSignUpResource | null | undefined,
  ) => Promise<void>;
}): UseEmailCodeAuthResult {
  const { signIn, signUp, complete } = args;
  const [mode, setMode] = useState<AuthFlowMode>(args.initialMode ?? 'sign-in');
  const [stage, setStage] = useState<EmailCodeStage>('email');
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = mode === 'sign-in' ? Boolean(signIn) : Boolean(signUp);

  const runAction = async (fn: () => Promise<void>) => {
    setError(null);
    setSubmitting(true);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected error.');
    } finally {
      setSubmitting(false);
    }
  };

  const start = (inputEmail: string) =>
    runAction(async () => {
      const trimmed = inputEmail.trim();
      if (!trimmed) {
        setError('Enter an email address.');
        return;
      }

      let result = await startInMode(trimmed, mode, signIn, signUp);
      if (result.error && isUnknownIdentifierError(result.error)) {
        const fallback: AuthFlowMode =
          mode === 'sign-in' ? 'sign-up' : 'sign-in';
        result = await startInMode(trimmed, fallback, signIn, signUp);
        if (!result.error) setMode(fallback);
      }
      if (result.error) {
        setError(result.error);
        return;
      }
      setEmail(trimmed);
      setStage('code');
    });

  const verify = (code: string) =>
    runAction(async () => {
      const trimmed = code.trim();
      if (!trimmed) {
        setError('Enter the 6-digit code.');
        return;
      }
      const result =
        mode === 'sign-in'
          ? await verifySignIn(signIn, trimmed)
          : await verifySignUp(signUp, trimmed);
      if (result.error) {
        setError(result.error);
        return;
      }
      if (result.complete) {
        await complete(mode, mode === 'sign-in' ? signIn : signUp);
        return;
      }
      setError(`${authLabel(mode)} not complete (status: ${result.status}).`);
    });

  const resend = () =>
    runAction(async () => {
      if (!email) return;
      const sendError =
        mode === 'sign-in'
          ? await resendSignIn(signIn, email)
          : await resendSignUp(signUp);
      if (sendError) setError(sendError);
    });

  return {
    stage,
    email,
    submitting,
    error,
    ready,
    start,
    verify,
    resend,
    reset: () => {
      setStage('email');
      setError(null);
    },
  };
}

export async function navigateToOnboarding(
  router: ReturnType<typeof useRouter>,
) {
  await router.navigate({ to: '/onboarding', search: emptyOnboardingSearch });
}

async function startInMode(
  address: string,
  targetMode: AuthFlowMode,
  signIn: EmailSignInResource | null | undefined,
  signUp: EmailSignUpResource | null | undefined,
): Promise<StartResult> {
  return targetMode === 'sign-in'
    ? startSignIn(signIn, address)
    : startSignUp(signUp, address);
}

async function startSignIn(
  signIn: EmailSignInResource | null | undefined,
  address: string,
): Promise<StartResult> {
  if (!signIn) return { error: 'Sign-in resource not ready.' };
  const { error: createError } = await signIn.create({ identifier: address });
  if (createError) return { error: mapClerkError(createError) };
  const { error: sendError } = await signIn.emailCode.sendCode({
    emailAddress: address,
  });
  if (sendError) return { error: mapClerkError(sendError) };
  return { error: null };
}

async function startSignUp(
  signUp: EmailSignUpResource | null | undefined,
  address: string,
): Promise<StartResult> {
  if (!signUp) return { error: 'Sign-up resource not ready.' };
  const { error: createError } = await signUp.create({ emailAddress: address });
  if (createError) return { error: mapClerkError(createError) };
  const { error: sendError } = await signUp.verifications.sendEmailCode();
  if (sendError) return { error: mapClerkError(sendError) };
  return { error: null };
}

async function verifySignIn(
  signIn: EmailSignInResource | null | undefined,
  code: string,
): Promise<VerifyResult> {
  if (!signIn) return { error: 'Sign-in resource not ready.' };
  const { error } = await signIn.emailCode.verifyCode({ code });
  if (error) return { error: mapClerkError(error) };
  return {
    complete: signIn.status === 'complete',
    status: signIn.status ?? undefined,
  };
}

async function verifySignUp(
  signUp: EmailSignUpResource | null | undefined,
  code: string,
): Promise<VerifyResult> {
  if (!signUp) return { error: 'Sign-up resource not ready.' };
  const { error } = await signUp.verifications.verifyEmailCode({ code });
  if (error) return { error: mapClerkError(error) };
  return {
    complete: signUp.status === 'complete',
    status: signUp.status ?? undefined,
  };
}

async function resendSignIn(
  signIn: EmailSignInResource | null | undefined,
  address: string,
): Promise<string | null> {
  if (!signIn) return null;
  const { error } = await signIn.emailCode.sendCode({ emailAddress: address });
  return error ? mapClerkError(error) : null;
}

async function resendSignUp(
  signUp: EmailSignUpResource | null | undefined,
): Promise<string | null> {
  if (!signUp) return null;
  const { error } = await signUp.verifications.sendEmailCode();
  return error ? mapClerkError(error) : null;
}

function authLabel(mode: AuthFlowMode): 'Sign-in' | 'Sign-up' {
  return mode === 'sign-in' ? 'Sign-in' : 'Sign-up';
}

export function mapClerkError(err: unknown): string {
  if (!err) return 'Unknown error.';
  if (typeof err === 'string') return err;
  const candidate = err as { message?: string; longMessage?: string };
  return candidate.longMessage ?? candidate.message ?? 'Something went wrong.';
}

function isUnknownIdentifierError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("couldn't find your account") ||
    lower.includes('no account found') ||
    lower.includes('already exists') ||
    lower.includes('taken')
  );
}
