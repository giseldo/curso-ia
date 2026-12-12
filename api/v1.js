const indexHandler = require('../lib/api-v1/index');
const catalogHandler = require('../lib/api-v1/catalog');
const searchHandler = require('../lib/api-v1/search');
const resourceHandler = require('../lib/api-v1/resource');
const markdownHandler = require('./markdown');
const notFoundHandler = require('./not-found');

const ROUTES = {
  '': indexHandler,
  catalog: catalogHandler,
  search: searchHandler,
  resource: resourceHandler,
  markdown: markdownHandler,
};

module.exports = (req, res) => {
  const query = req.query && typeof req.query === 'object' ? { ...req.query } : {};
  let endpoint = typeof query._v1 === 'string' ? query._v1 : '';
  delete query._v1;
  if (!endpoint && req.url) {
    const pathname = String(req.url).split('?')[0];
    const match = pathname.match(/^\/api\/v1\/([a-z0-9-]+)\/?$/);
    if (match) endpoint = match[1];
  }
  req.query = query;
  const handler = ROUTES[endpoint];
  if (!handler) return notFoundHandler(req, res);
  return handler(req, res);
};
