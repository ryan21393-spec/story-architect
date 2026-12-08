import { envConfig } from './config/env.js';
import { createApp } from './app.js';

const app = createApp({ config: envConfig });

app.listen(envConfig.port, () => {
  console.log(
    `[Story Architect] Server listening on port ${envConfig.port} ` +
      `(env=${envConfig.nodeEnv}, schema=${envConfig.supabaseSchema}, bucket=${envConfig.supabaseBucketName})`
  );
  if (envConfig.missingEnvVars.length > 0) {
    console.warn(
      `[Story Architect] Missing environment variables: ${envConfig.missingEnvVars.join(', ')}`
    );
  }
});
