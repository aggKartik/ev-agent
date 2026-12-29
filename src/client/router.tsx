import type { QueryClient } from '@tanstack/react-query';
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { parseOnboardingSearch } from '#/client/features/onboarding/helpers/search';
import { parsePlanSearch } from '#/client/features/plan/helpers/navigation';
import { CandidatePending } from './CandidatePending';
import { CandidateRoot } from './CandidateRoot';
import { waitForClerkReady } from './clerkSession';
import { requireOnboarded, requireOnboardingAccess } from './guards';
import { DashboardPage } from './pages/DashboardPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { PlanPage } from './pages/PlanPage';
import { SignInPage } from './pages/SignInPage';
import { SignUpPage } from './pages/SignUpPage';
import { SsoCallbackPage } from './pages/SsoCallbackPage';
import { WelcomePage } from './pages/WelcomePage';

type CandidateRouterContext = {
  queryClient: QueryClient;
};

const rootRoute = createRootRouteWithContext<CandidateRouterContext>()({
  beforeLoad: async () => {
    await waitForClerkReady();
  },
  component: CandidateRoot,
  pendingComponent: CandidatePending,
  pendingMs: 0,
  pendingMinMs: 0,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: WelcomePage,
});

const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sign-in',
  component: SignInPage,
});

const signUpRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sign-up',
  component: SignUpPage,
});

const ssoCallbackRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sso-callback',
  component: SsoCallbackPage,
});

const onboardingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/onboarding',
  validateSearch: parseOnboardingSearch,
  beforeLoad: async ({ context, search }) => {
    await requireOnboardingAccess(context.queryClient, search.force);
  },
  component: OnboardingPage,
});

const dashboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/dashboard',
  beforeLoad: async ({ context }) => {
    await requireOnboarded(context.queryClient, 'dashboard');
  },
  component: DashboardPage,
});

const planRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/plan',
  validateSearch: parsePlanSearch,
  beforeLoad: async ({ context }) => {
    await requireOnboarded(context.queryClient, 'plan');
  },
  component: PlanPage,
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  signInRoute,
  signUpRoute,
  ssoCallbackRoute,
  onboardingRoute,
  dashboardRoute,
  planRoute,
]);

export function createCandidateRouter(queryClient: QueryClient) {
  return createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: 'intent',
    defaultPendingComponent: CandidatePending,
    defaultPendingMs: 0,
    defaultPendingMinMs: 0,
  });
}
