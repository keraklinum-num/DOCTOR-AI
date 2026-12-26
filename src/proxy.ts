import createMiddleware from 'next-intl/middleware';
import {routing} from './i18n/routing';

export const proxy = createMiddleware(routing);
export default proxy;

export const config = {
  // Match all pathnames except for
  // - /api (API routes)
  // - /_next (Next.js internals)
  // - /static (Inside /public)
  // - all root files (favicon.ico, etc.)
  matcher: ['/((?!api|_next|.*\\..*).*)']
};
