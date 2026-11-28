import { Navigate, useSearchParams } from 'react-router';
import { useAuth } from '../auth/AuthProvider.js';
import { SignIn } from '../auth/SignIn.js';
import { Loading } from '../components/Loading.js';

export function SignInPage() {
  const { status } = useAuth();
  const [params] = useSearchParams();
  const next = params.get('next');

  if (status === 'loading') return <Loading />;
  if (status === 'signed-in') return <Navigate to={next?.startsWith('/') && !next.startsWith('//') ? next : '/'} replace />;
  return <SignIn initialStep={params.get('mode') === 'signup' ? 'signUp' : 'signIn'} />;
}
