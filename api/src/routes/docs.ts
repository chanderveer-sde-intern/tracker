import { Router } from 'express';
import path from 'path';
import { config } from '../config';

// GET /docs          Swagger UI (interactive API documentation)
// GET /openapi.yaml  the OpenAPI description it reads (docs/openapi.yaml in the repository)
// On in development. In production only when ENABLE_API_DOCS=true.
export const docsRouter = Router();

const enabled = !config.isProd || process.env.ENABLE_API_DOCS === 'true';

const html = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Tracker API docs</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
  </head>
  <body>
    <div id="ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
    <script>
      window.ui = SwaggerUIBundle({ url: '/openapi.yaml', dom_id: '#ui', persistAuthorization: true });
    </script>
  </body>
</html>`;

if (enabled) {
  docsRouter.get('/openapi.yaml', (_req, res) => {
    res.type('text/yaml').sendFile(path.resolve(__dirname, '../../../docs/openapi.yaml'));
  });
  docsRouter.get('/docs', (_req, res) => {
    res.type('html').send(html);
  });
}

