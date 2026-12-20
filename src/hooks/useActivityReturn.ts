import { useLocation, useNavigate } from 'react-router-dom';
import { ACCOUNT_ACTIVITY, isActivityDestination } from '../lib/accountRoutes';

/** Only contextual destinations push this marker; regular tabs keep their usual behavior. */
export function useActivityReturn() {
  const location = useLocation(), navigate = useNavigate();
  if (!isActivityDestination(location.pathname, location.state)) return null;
  return () => {
    if (window.history.state?.idx > 0) navigate(-1);
    else navigate(ACCOUNT_ACTIVITY, { replace: true });
  };
}
