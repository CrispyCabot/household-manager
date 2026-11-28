import { SignInScreen, type SignInScreenProps } from '@chrisbridewell/auth';
import { Link } from 'react-router';

export function SignIn({ initialStep }: Pick<SignInScreenProps, 'initialStep'>) {
  return (
    <SignInScreen
      appName="household-manager"
      initialStep={initialStep ?? 'signIn'}
      footer={<Link to="/privacy">Privacy policy</Link>}
    />
  );
}
