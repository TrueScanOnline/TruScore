const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const closedPrelaunch = process.env.EXPO_PUBLIC_CLOSED_PRELAUNCH_VISUAL_UAT === '1';
const defaultResolveRequest = config.resolver.resolveRequest;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const normalised = String(moduleName).replace(/\\/g, '/');
  if (!closedPrelaunch && /closedPrelaunchMarks$/.test(normalised) && !normalised.includes('.stub')) {
    const stub = normalised.replace(/closedPrelaunchMarks$/, 'closedPrelaunchMarks.stub');
    if (defaultResolveRequest) return defaultResolveRequest(context, stub, platform);
    return context.resolveRequest(context, stub, platform);
  }
  if (defaultResolveRequest) return defaultResolveRequest(context, moduleName, platform);
  return context.resolveRequest(context, moduleName, platform);
};

// Expo Go asks for a multipart Metro response. On this Windows Node server that
// response is Transfer-Encoding: chunked, and OkHttp's chunk parser fails with
// "Expected leading [0-9a-fA-F] character but was 0xd" while reading it. The
// same bundle served as one Content-Length body is accepted. Dropping the
// multipart preference keeps Expo Go on that single-body path. EAS builds do
// not use this dev server.
const existingEnhanceMiddleware = config.server?.enhanceMiddleware;
config.server = config.server ?? {};
config.server.enhanceMiddleware = (middleware, server) => {
  const next = existingEnhanceMiddleware
    ? existingEnhanceMiddleware(middleware, server)
    : middleware;
  return (req, res, innerNext) => {
    const accept = req.headers?.accept;
    if (typeof accept === 'string' && accept.toLowerCase().includes('multipart/mixed')) {
      const retained = accept
        .split(',')
        .map((part) => part.trim())
        .filter((part) => part && !part.toLowerCase().startsWith('multipart/mixed'));
      req.headers.accept = retained.length > 0 ? retained.join(', ') : '*/*';
    }
    return next(req, res, innerNext);
  };
};

module.exports = config;

