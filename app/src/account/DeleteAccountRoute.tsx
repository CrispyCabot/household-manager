import { DeleteAccountPage } from '@chrisbridewell/auth';
import { Link } from 'react-router';
import { AccountDataSummary } from './AccountDataSummary.js';
import { deleteAccount } from './deleteAccount.js';

/** Public, signed-out-friendly page that Google Play's account deletion link points to. */
export function DeleteAccountRoute() {
  return (
    <DeleteAccountPage
      appName="household-manager"
      onDelete={deleteAccount}
      appDataSummary={<AccountDataSummary />}
      footer={<Link to="/privacy">Privacy policy</Link>}
    />
  );
}
