import type { QueryClient } from '@tanstack/react-query';
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { SignInPage } from '#/client/auth/sign-in/SignInPage';
import { SignUpPage } from '#/client/auth/sign-up/SignUpPage';
import { SsoCallbackPage } from '#/client/auth/sso-callback/SsoCallbackPage';
import { DashboardPage } from '#/client/dashboard/DashboardPage';
import { WelcomePage } from '#/client/home/WelcomePage';
import { parseOnboardingSearch } from '#/client/navigation/onboardingSearch';
import { parsePlanSearch } from '#/client/navigation/planSearch';
import { OnboardingPage } from '#/client/onboarding/OnboardingPage';
import { PlanPage } from '#/client/plan/PlanPage';
import { CandidatePending } from './CandidatePending';
import { CandidateRoot } from './CandidateRoot';
import { waitForClerkReady } from './clerkSession';
import { requireOnboarded, requireOnboardingAccess } from './guards';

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
