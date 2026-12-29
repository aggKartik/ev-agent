const ASSET_PREFIXES = [
  '/src/',
  '/@',
  '/node_modules/',
  '/api',
  '/health',
  '/.well-known',
];

export function isClientHtmlUrl(url: string) {
  return url === '/client.html' || url.startsWith('/client.html?');
}

export function isCandidateHtmlNavigation(url: string, accept: string) {
  return (
    accept.includes('text/html') &&
    ASSET_PREFIXES.every((prefix) => !url.startsWith(prefix))
  );
}

type CandidateRequest = {
  url?: string;
  headers: { accept?: string };
};

type CandidateResponse = {
  statusCode: number;
  setHeader: (name: string, value: string) => void;
  end: () => void;
};

export function handleCandidateHtmlRequest(
  req: CandidateRequest,
  res: CandidateResponse,
  next: () => void,
) {
  const url = req.url ?? '/';
  if (isClientHtmlUrl(url)) {
    res.statusCode = 302;
    res.setHeader('Location', '/');
    res.end();
    return;
  }
  if (isCandidateHtmlNavigation(url, req.headers.accept ?? '')) {
    req.url = '/client.html';
  }
  next();
}
