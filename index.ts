import { createApp } from '../server.ts';

const app = createApp();

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

export default app;
