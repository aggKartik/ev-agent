import { Link } from '@tanstack/react-router';
import type { ComponentType, ReactNode } from 'react';
import { Box, Stack } from 'styled-system/jsx';
import { Text } from '#/client/components/ui/Text';
import AuthShell from '#/client/features/auth/components/AuthShell';
import GoogleButton from '#/client/features/auth/components/GoogleButton';
import type { AuthFlowMode } from '#/client/features/auth/types/auth-flows';
import { css } from '#/styled-system/css';
import { step } from '#/styled-system/recipes/step';

const actionsClass = css({
  marginTop: '5.5',
  display: 'flex',
  alignItems: 'center',
  gap: '3',
  flexWrap: 'wrap',
  justifyContent: 'center',
});

const altLinkAnchorClass = css({
  color: 'peach.400',
  textDecoration: 'none',
  _hover: { textDecoration: 'underline' },
});

const dividerClass = css({
  display: 'flex',
  alignItems: 'center',
  gap: '3',
  width: '100%',
  maxWidth: '420px',
  marginTop: '5',
  marginBottom: '3',
  color: 'cream.600',
  textStyle: 'mono-meta',
  '&::before, &::after': {
    content: '""',
    flex: 1,
    height: '1px',
    background: 'rgba(245, 234, 208, 0.18)',
  },
});

const COPY = {
  'sign-in': {
    kicker: 'SIGN IN',
    titleLead: 'Welcome',
    titleEm: 'back',
    desc: 'Continue with Google to pick up where you left off.',
    altLead: 'New here?',
    altTo: '/sign-up' as const,
    altLabel: 'Create an account',
  },
  'sign-up': {
    kicker: 'SIGN UP',
    titleLead: 'Start your',
    titleEm: 'first trip',
    desc: "Sign up with Google in one tap — we'll set up your garage and route preferences next.",
    altLead: 'Already have an account?',
    altTo: '/sign-in' as const,
    altLabel: 'Sign in',
  },
};

export default function AuthModeCard({
  mode,
  header,
  start,
  submitting,
  error,
  EmailForm,
}: {
  mode: AuthFlowMode;
  header: ReactNode;
  start: () => void;
  submitting: boolean;
  error: string | null;
  EmailForm: ComponentType<{ mode: AuthFlowMode }>;
}) {
  const copy = COPY[mode];
  const stepClasses = step({ single: true });

  return (
    <AuthShell header={header}>
      <Box className={stepClasses.card}>
        <Stack textAlign="center" alignItems="center" gap="0">
          <Box className={stepClasses.kicker}>{copy.kicker}</Box>
          <Text as="h1" className={stepClasses.title}>
            {copy.titleLead}{' '}
            <Box as="em">
              {copy.titleEm}
              <Box as="span" className={stepClasses.titlePunct}>
                .
              </Box>
            </Box>
          </Text>
          <Text className={stepClasses.desc}>{copy.desc}</Text>
          <Stack direction="row" className={actionsClass}>
            <GoogleButton onClick={start} loading={submitting} />
          </Stack>
          {error ? (
            <Text
              textStyle="caption"
              color="magenta.400"
              marginTop="4"
              maxWidth="420px"
            >
              {error}
            </Text>
          ) : null}
          <Box className={dividerClass}>OR</Box>
          <EmailForm mode={mode} />
          <Text as="div" textStyle="mono-meta" color="cream.600" marginTop="4">
            {copy.altLead}{' '}
            <Link to={copy.altTo} className={altLinkAnchorClass}>
              {copy.altLabel}
            </Link>
          </Text>
        </Stack>
      </Box>
    </AuthShell>
  );
}
