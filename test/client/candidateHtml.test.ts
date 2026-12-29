import { describe, expect, it, vi } from 'vitest';
import {
  handleCandidateHtmlRequest,
  isCandidateHtmlNavigation,
  isClientHtmlUrl,
} from '#/client/candidateHtml';

describe('candidate HTML routing', () => {
  it('redirects the document path and rewrites browser navigations', () => {
    expect(isClientHtmlUrl('/client.html')).toBe(true);
    expect(isClientHtmlUrl('/client.html?x=1')).toBe(true);
    expect(isClientHtmlUrl('/')).toBe(false);
    expect(isCandidateHtmlNavigation('/', 'text/html')).toBe(true);
    expect(isCandidateHtmlNavigation('/sign-in', 'text/html')).toBe(true);
    expect(isCandidateHtmlNavigation('/api/me', 'text/html')).toBe(false);
    expect(isCandidateHtmlNavigation('/health', 'text/html')).toBe(false);
    expect(isCandidateHtmlNavigation('/', 'application/json')).toBe(false);
  });

  it('redirects /client.html and rewrites a page request', () => {
    const redirect = {
      statusCode: 200,
      setHeader: vi.fn(),
      end: vi.fn(),
    };
    const next = vi.fn();
    handleCandidateHtmlRequest(
      { url: '/client.html', headers: { accept: 'text/html' } },
      redirect,
      next,
    );
    expect(redirect.statusCode).toBe(302);
    expect(redirect.setHeader).toHaveBeenCalledWith('Location', '/');
    expect(next).not.toHaveBeenCalled();

    const page = { url: '/sign-in', headers: { accept: 'text/html' } };
    handleCandidateHtmlRequest(
      page,
      { statusCode: 200, setHeader: vi.fn(), end: vi.fn() },
      next,
    );
    expect(page.url).toBe('/client.html');
    expect(next).toHaveBeenCalledOnce();
  });
});
