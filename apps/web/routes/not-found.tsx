import { data, type LoaderFunctionArgs } from 'react-router';
import { appContext } from '@betreuungsbuero/http-context';
export function loader({ context }: LoaderFunctionArgs) {
  throw data({ message: 'Diese Adresse ist nicht vorhanden.', traceId: appContext(context).traceId }, 404);
}
export default function NotFound() { return null; }
export { RouteError as ErrorBoundary } from '../route-error.tsx';
export const action = loader;
