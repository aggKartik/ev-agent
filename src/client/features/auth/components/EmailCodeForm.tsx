import { useEmailCodeAuthRest } from '#/client/features/auth/hooks/useEmailCodeAuthRest';
import {
  type EmailCodeFormProps,
  EmailCodeFormView,
} from './EmailCodeFormView';

export default function EmailCodeForm({ mode }: EmailCodeFormProps) {
  const auth = useEmailCodeAuthRest(mode);
  return <EmailCodeFormView auth={auth} />;
}
