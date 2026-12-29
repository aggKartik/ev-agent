import { useEmailCodeAuth } from '#/features/auth/hooks/useEmailCodeAuth';
import {
  type EmailCodeFormProps,
  EmailCodeFormView,
} from './EmailCodeFormView';

export default function EmailCodeFormStart({ mode }: EmailCodeFormProps) {
  const auth = useEmailCodeAuth(mode);
  return <EmailCodeFormView auth={auth} />;
}
