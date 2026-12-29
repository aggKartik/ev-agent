import type { ReactNode } from 'react';
import { Box, Stack } from 'styled-system/jsx';
import Spinner from '#/components/ui/Spinner';
import { Text } from '#/components/ui/Text';
import AuthShell from '#/features/auth/components/AuthShell';

export default function SsoCallbackView({
  header,
  callback,
}: {
  header: ReactNode;
  callback: ReactNode;
}) {
  return (
    <AuthShell header={header}>
      <Stack alignItems="center" gap="5" paddingY="10" textAlign="center">
        <Spinner size="32px" label="Completing sign-in" />
        <Text textStyle="mono-meta" color="cream.600">
          Completing sign-in…
        </Text>
        <Box id="clerk-captcha" />
      </Stack>
      {callback}
    </AuthShell>
  );
}
