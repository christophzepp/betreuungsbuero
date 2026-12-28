import { isRouteErrorResponse, useRouteError, useRouteLoaderData, useLocation } from 'react-router';
import { PageError } from '@betreuungsbuero/ui/page-error';
export function RouteError() {
  const error = useRouteError(), location = useLocation();
  const root = useRouteLoaderData('root') as { traceId?: string } | undefined;
  const response = isRouteErrorResponse(error) ? error : null;
  return <PageError status={response?.status} message={typeof response?.data?.message === 'string' ? response.data.message : undefined}
    traceId={typeof response?.data?.traceId === 'string' ? response.data.traceId : root?.traceId} path={location.pathname + location.search} />;
}
